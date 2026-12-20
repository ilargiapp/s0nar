// Importar playlists de otras apps: Spotify, Apple Music, Deezer, Tidal, YouTube…
// Lee CSV, M3U/M3U8, XSPF, TXT, JSON o un enlace de playlist de YouTube y busca cada canción.
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- lectores de formatos ---------- */
function parseCSV(text) {
  const first = text.split('\n')[0];
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : first.includes('\t') ? '\t' : ',';
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  const find = res => { for (const re of res) { const i = head.findIndex(h => re.test(h)); if (i >= 0) return i; } return -1; };
  const ti = find([/^(track ?name|song ?name|track ?title|title|t[ií]tulo|canci[oó]n|song|track)$/, /track|title|song|t[ií]tulo|canci/, /^name$|nombre/]);
  const ai = find([/^(artist ?name\(s\)|artist ?names?|artists?|artista?s?)$/, /artist|artista|creator|int[eé]rprete/]);
  if (ti < 0) throw new Error('No encuentro la columna del título en el CSV. Columnas: ' + head.join(', '));
  return rows.filter(r => r[ti]?.trim()).map(r => ({ title: r[ti].trim(), artist: ai >= 0 ? (r[ai] || '').split(/[;,]/)[0].trim() : '' }));
}
function splitLine(s) {
  s = s.replace(/^\s*\d{1,3}[.)\-:]?\s+/, '').trim();
  const m = s.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  const b = s.match(/^(.+?)\s+(?:by|de)\s+(.+)$/i);
  if (b) return { title: b[1].trim(), artist: b[2].trim() };
  return { title: s, artist: '' };
}
function parseM3U(text) {
  const out = []; let info = null;
  for (const l of text.split(/\r?\n/).map(l => l.trim())) {
    if (l.startsWith('#EXTINF')) info = l.replace(/^#EXTINF:[^,]*,/, '');
    else if (l && !l.startsWith('#')) {
      let name = info;
      if (!name) { try { name = decodeURIComponent(l); } catch { name = l; } name = name.split(/[\\/]/).pop().replace(/\.\w{2,4}$/, '').replace(/_/g, ' '); }
      out.push(splitLine(name)); info = null;
    }
  }
  return out;
}
function parseXSPF(text) {
  const d = new DOMParser().parseFromString(text, 'application/xml');
  return [...d.getElementsByTagName('track')].map(t => ({
    title: t.getElementsByTagName('title')[0]?.textContent.trim() || '',
    artist: t.getElementsByTagName('creator')[0]?.textContent.trim() || '',
  })).filter(t => t.title);
}
const parseText = text => text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(splitLine);

function parseFile(name, text) {
  text = text.replace(/^\uFEFF/, '');
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'json') {
    const j = JSON.parse(text);
    if (j.app === 's0nar' && Array.isArray(j.lists)) return { backup: j.lists };
    const arr = Array.isArray(j) ? j : j.tracks || j.items || [];
    return { items: arr.map(t => ({ title: t.title || t.name || t.trackName || '', artist: t.artist || t.artistName || t.artists?.[0]?.name || '' })).filter(t => t.title) };
  }
  if (ext === 'csv' || ext === 'tsv') return { items: parseCSV(text) };
  if (ext === 'm3u' || ext === 'm3u8') return { items: parseM3U(text) };
  if (ext === 'xspf' || text.trim().startsWith('<?xml')) return { items: parseXSPF(text) };
  return { items: parseText(text) };
}

/* ---------- emparejar canciones ---------- */
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\((feat|ft|with|con)[^)]*\)|\[[^\]]*\]|-\s*(remaster(ed)?|live|en vivo|radio edit|single version|official).*$/g, ' ')
  .replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(w => w && !['the', 'el', 'la', 'official', 'video', 'audio', 'lyrics', 'letra', 'hd', 'feat', 'ft'].includes(w));
function sim(want, got) {
  const a = norm(want), b = new Set(norm(got));
  return a.length ? a.filter(w => b.has(w)).length / a.length : 0;
}
const VERSION = /\b(remix|rmx|flip|edit|bootleg|cover|mashup|vip|dub|rework|refix|remake|slowed|sped up|nightcore|8d|karaoke|tribute|tributo|instrumental|acoustic|acustic[oa]|live|en vivo|mix)\b/i;
// Devuelve {s: puntuación 0-1, why: motivo si es dudosa}
function score(item, t) {
  const ts = sim(item.title, t.title + ' ' + (item.artist ? '' : t.artist));
  if (ts < 0.5) return { s: ts * 0.6 };
  let s = ts, why = '';
  if (item.artist) {
    const up = sim(item.artist, t.artist), inTitle = sim(item.artist, t.title);
    s = 0.6 * ts + 0.4 * Math.max(up, inTitle * 0.75);
    if (up < 0.5 && inTitle >= 0.5) why = 'subida por ' + t.artist;
    if (up < 0.5 && inTitle < 0.5) { s = Math.min(s, 0.45); why = 'otro artista'; }
  }
  const extra = (t.title.match(VERSION) || [])[0];
  if (extra && !VERSION.test(item.title)) { s = Math.min(s, 0.5); why = extra.toLowerCase() + (why ? ', ' + why : ''); }
  return { s, why };
}
async function matchOne(item, source) {
  const q = [item.artist, item.title].filter(Boolean).join(' ').replace(/\(.*?\)|\[.*?\]/g, ' ').trim();
  const found = await Sources[source].search(q);
  let best = null, bs = 0, why = '';
  for (const t of found.slice(0, 15)) { const r = score(item, t); if (r.s > bs) { bs = r.s; best = t; why = r.why; } }
  if (item.sc != null && bs <= item.sc) return; // en un reintento, conserva la mejor
  item.sc = bs;
  item.match = bs >= 0.3 ? best : null; item.why = bs < 0.75 ? why : '';
  item.conf = bs >= 0.6 ? 'ok' : bs >= 0.3 ? 'dudosa' : 'no';
  item.use = item.conf === 'ok';
}

/* ---------- estado y vista ---------- */
const imp = { items: [], name: '', running: false, stop: false, done: 0, msg: '' };

const HELP = [
  ['Spotify', 'Abre <a href="https://exportify.app" target="_blank" rel="noopener">exportify.app</a>, inicia sesión y exporta la playlist a CSV. Súbelo aquí.'],
  ['Apple Music, Deezer, Tidal, Amazon', 'En <a href="https://www.tunemymusic.com" target="_blank" rel="noopener">tunemymusic.com</a> elige tu app como origen y «Exportar a archivo» (CSV o TXT).'],
  ['YouTube y YouTube Music', 'Pega el enlace de la playlist (debe ser pública u oculta). Necesita tu clave de YouTube en Ajustes.'],
  ['SoundCloud', 'Pega los enlaces de las canciones, uno por línea, o el enlace de una playlist o perfil. Se reproducen con el reproductor oficial de SoundCloud.'],
  ['iTunes, VLC, Winamp…', 'Exporta la lista como M3U, M3U8 o XSPF y súbela.'],
  ['Cualquier otra', 'Copia los títulos y pégalos, uno por línea: «Artista - Canción».'],
];

function view(v) {
  const ytKey = !!YouTube.key();
  const n = imp.items.length, ok = imp.items.filter(i => i.use).length;
  v.innerHTML = `<h3>Importar playlist</h3>
  ${n ? '' : `
  <div class="imp">
    <div class="box">
      <label>Pega un enlace de YouTube o una lista de canciones
        <textarea id="impText" rows="7" placeholder="Enlace de playlist de YouTube, o enlaces de SoundCloud / YouTube (uno por línea)\n\no una canción por línea:\nRosalía - Despechá\nDaft Punk - One More Time"></textarea></label>
      <label>O sube un archivo (CSV, M3U, M3U8, XSPF, TXT, JSON)
        <input id="impFile" type="file" accept=".csv,.tsv,.m3u,.m3u8,.xspf,.txt,.json"></label>
      <div class="row2">
        <label>Buscar las canciones en
          <select id="impSrc"><option value="audius">Audius (sin límite)</option><option value="youtube" ${ytKey ? '' : 'disabled'}>YouTube${ytKey ? '' : ' (no activado)'}</option></select></label>
        <button id="impGo">Analizar</button>
      </div>
      ${imp.msg ? `<p class="notice">${esc(imp.msg)}</p>` : ''}
    </div>
    <div class="help"><b>Cómo sacar tu playlist de…</b>${HELP.map(([a, b]) => `<details><summary>${a}</summary><p>${b}</p></details>`).join('')}</div>
  </div>
  <h3>Copia de seguridad</h3>
  <p class="empty">Descarga todas tus playlists y «Me gusta» de s0nar para pasarlas a otro dispositivo. Para restaurarlas, sube ese archivo .json arriba.</p>
  <p><button id="impBackup" class="ghost outline">Descargar copia (.json)</button></p>`}
  ${n ? `
  <div class="impbar">
    <input id="impName" value="${esc(imp.name)}" placeholder="Nombre de la playlist" aria-label="Nombre de la playlist">
    ${imp.running ? `<button id="impStop" class="ghost outline">Detener</button>` : `<button id="impSave" ${ok ? '' : 'disabled'}>Guardar ${ok} canciones</button><button id="impReset" class="ghost">Descartar</button>`}
  </div>
  <div class="prog"><i style="width:${n ? imp.done / n * 100 : 0}%"></i></div>
  <p class="empty">${imp.running ? `Buscando ${imp.done} de ${n}…` : `${imp.items.filter(i => i.conf === 'ok').length} encontradas · ${imp.items.filter(i => i.conf === 'dudosa').length} dudosas (revísalas) · ${imp.items.filter(i => i.conf === 'no').length} sin encontrar`}</p>
  ${!imp.running && imp.src === 'audius' && imp.items.filter(i => i.conf !== 'ok').length > imp.items.length / 3 ? `<p class="notice">Audius es música independiente: de artistas comerciales suele tener solo remixes. ${YouTube.key() ? '<button id="impRetryYT" class="ghost outline">Buscar las que faltan en YouTube</button>' : 'Con la búsqueda de YouTube activada (en Ajustes) encontrarás casi todo.'}</p>` : ''}
  <div class="rows improws">${imp.items.map((it, i) => `
    <label class="r ${it.conf || ''}">
      <input type="checkbox" data-use="${i}" ${it.use ? 'checked' : ''} ${it.match ? '' : 'disabled'} aria-label="Incluir">
      <div><span>${esc([it.artist, it.title].filter(Boolean).join(' - '))}</span><br>
        ${it.match ? `<b>${esc(it.match.title)}</b> <span>· ${esc(it.match.artist)}</span>${it.why && it.conf === 'dudosa' ? ` <em>${esc(it.why)}</em>` : ''}` : `<span>${it.conf ? 'No encontrada' : '…'}</span>`}</div>
      ${it.match ? `<img src="${esc(it.match.art)}" alt="" loading="lazy">` : '<span></span>'}
      <span class="tag">${{ ok: '✓', dudosa: '¿?', no: '✕' }[it.conf] || ''}</span>
    </label>`).join('')}</div>` : ''}`;
}

async function runMatch(source, only) {
  imp.src = source; imp.running = true; imp.stop = false; imp.done = only ? imp.items.length - only.length : 0; App.go('import');
  const todo = only || imp.items.slice(); const workers = source === 'youtube' ? 2 : 4;
  let last = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (todo.length && !imp.stop) {
      const it = todo.shift();
      try { await matchOne(it, source); } catch (e) { it.conf = 'no'; it.match = null; if (/quota|clave|key/i.test(e.message)) { imp.stop = true; App.toast(e.message); } }
      imp.done++;
      if (App.st.view === 'import' && Date.now() - last > 300) { last = Date.now(); App.render(); }
    }
  }));
  imp.items.forEach(i => i.conf ??= 'no');
  imp.running = false; if (App.st.view === 'import') App.render();
}

async function analyze() {
  imp.msg = '';
  const text = $('#impText').value.trim(), file = $('#impFile').files[0], source = $('#impSrc').value;
  try {
    let parsed;
    const list = text.match(/[?&]list=([\w-]+)/);
    if (!file && list) {
      imp.name = 'Playlist de YouTube';
      imp.items = [{ title: 'Cargando playlist de YouTube…', conf: '' }]; App.go('import');
      const tracks = await YouTube.playlist(list[1]);
      imp.items = tracks.map(t => ({ title: t.title, artist: t.artist, match: t, conf: 'ok', use: true }));
      return App.go('import');
    }
    if (!file && /open\.spotify\.com|music\.apple\.com|deezer\.com|tidal\.com/.test(text))
      throw new Error('Ese servicio no deja leer playlists desde otra web. Mira «Cómo sacar tu playlist de…» para exportarla a un archivo.');
    if (file) { parsed = parseFile(file.name, await file.text()); imp.name = file.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' '); }
    else if (text) {
      // Enlaces directos (SoundCloud, vídeos de YouTube) no necesitan búsqueda
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const links = lines.map(fromAnyUrl);
      if (links.some(Boolean)) {
        imp.name = links.every(l => l?.source === 'soundcloud') ? 'De SoundCloud' : 'Importada';
        imp.items = lines.map((l, i) => links[i] ? { title: l, artist: '', match: links[i], conf: 'ok', use: true } : { ...splitLine(l) });
        App.go('import');
        await Promise.all(imp.items.filter(i => i.match?.source === 'soundcloud').map(i => SoundCloud.enrich(i.match)));
        if (imp.items.some(i => !i.match)) return runMatch(source, imp.items.filter(i => !i.match));
        return App.go('import');
      }
      parsed = { items: parseText(text) }; imp.name = 'Importada';
    }
    else throw new Error('Pega una lista o elige un archivo.');
    if (parsed.backup) return restore(parsed.backup);
    if (!parsed.items.length) throw new Error('No he encontrado canciones en eso.');
    if (parsed.items.length > 1000) parsed.items.length = 1000;
    if (source === 'youtube' && parsed.items.length > 90) App.toast('YouTube permite unas 90 búsquedas al día con una clave gratuita: puede que no termine.');
    imp.items = parsed.items.map(i => ({ ...i }));
    runMatch(source);
  } catch (e) { imp.items = []; imp.msg = e.message; App.go('import'); }
}

function restore(lists) {
  const { st } = App; let n = 0;
  for (const l of lists) {
    if (l.name === '__likes__') { for (const t of l.tracks) if (!st.likes.some(x => x.id === t.id)) st.likes.push(t); continue; }
    st.lists.push({ name: l.name, tracks: l.tracks || [] }); n++;
  }
  App.persist(); App.renderLists(); App.toast(`Restauradas ${n} playlists`); App.go('home');
}
function backup() {
  const { st } = App;
  const data = { app: 's0nar', version: 1, date: new Date().toISOString(), lists: [...st.lists, { name: '__likes__', tracks: st.likes }] };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = 's0nar-copia.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function save() {
  const { st } = App;
  const tracks = imp.items.filter(i => i.use && i.match).map(i => i.match);
  st.lists.push({ name: ($('#impName').value.trim() || imp.name || 'Importada'), tracks });
  App.persist(); App.renderLists(); App.toast(`Playlist guardada con ${tracks.length} canciones`);
  imp.items = []; App.go('list:' + (st.lists.length - 1));
}

document.addEventListener('click', e => {
  if (App.st.view !== 'import') return;
  const id = e.target.id;
  if (id === 'impGo') analyze();
  if (id === 'impStop') imp.stop = true;
  if (id === 'impSave') save();
  if (id === 'impReset') { imp.items = []; App.go('import'); }
  if (id === 'impBackup') backup();
  if (id === 'impRetryYT') runMatch('youtube', imp.items.filter(i => i.conf !== 'ok'));
});
document.addEventListener('change', e => {
  const u = e.target.dataset?.use; if (u !== undefined) { imp.items[u].use = e.target.checked; const ok = imp.items.filter(i => i.use).length; const b = $('#impSave'); if (b) { b.textContent = `Guardar ${ok} canciones`; b.disabled = !ok; } }
});
document.addEventListener('input', e => { if (e.target.id === 'impName') imp.name = e.target.value; });

window.Views = { ...(window.Views || {}), import: view };
window.Importer = { parseCSV, parseM3U, parseXSPF, parseText, score };
}
