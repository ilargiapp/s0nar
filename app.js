{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const GENRES = ['All', 'Electronic', 'Hip-Hop/Rap', 'Pop', 'Rock', 'Lo-Fi', 'House', 'Latin', 'R&B/Soul', 'Jazz', 'Classical', 'Ambient', 'Reggae', 'Techno', 'Alternative'];

const st = {
  queue: load('queue', []), idx: load('idx', -1),
  likes: load('likes', []), lists: load('lists', []),
  shuffle: false, repeat: false, playing: false,
  results: [], view: 'home', genre: 'All',
};
const persist = () => { save('queue', st.queue); save('idx', st.idx); save('likes', st.likes); save('lists', st.lists); };

/* ---------- reproducción ---------- */
const audio = $('#audio');
let yt = null, ytReady = false, ytTimer = null;
window.onYouTubeIframeAPIReady = () => {
  yt = new YT.Player('yt', {
    playerVars: { playsinline: 1, rel: 0 },
    events: {
      onReady: () => { ytReady = true; yt.setVolume(+$('#volume').value); },
      onStateChange: e => {
        if (e.data === YT.PlayerState.ENDED) next(true);
        setPlaying(e.data === YT.PlayerState.PLAYING);
        const t = cur(), d = yt.getVideoData?.();
        if (e.data === YT.PlayerState.PLAYING && t?.title === 'Vídeo de YouTube' && d?.title) {
          t.title = d.title; t.artist = (d.author || '').replace(/ - Topic$/, ''); syncMeta(t); persist(); showNow(); if (st.view === 'queue') render();
        }
      },
      onError: () => { toast('Este vídeo no se puede reproducir incrustado, saltando…'); next(true); },
    },
  });
};
function loadYT() {
  if (document.getElementById('ytapi')) return;
  const s = document.createElement('script'); s.id = 'ytapi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
}

// Copia los datos reales de una pista a todas sus apariciones (playlists, me gusta)
function syncMeta(t) {
  for (const list of [st.likes, ...st.lists.map(l => l.tracks)])
    for (const x of list) if (x.id === t.id && x !== t) Object.assign(x, { title: t.title, artist: t.artist, art: t.art, duration: t.duration, ...(t.scApi && { scApi: t.scApi, kind: t.kind }) });
}
/* SoundCloud (reproductor oficial incrustado) */
let sc = null, scReady = false, scPos = 0, scDur = 0, scPlayAt = 0, scFinishAt = 0;
function loadSC(cb) {
  if (window.SC?.Widget) return cb();
  let s = document.getElementById('scapi');
  if (!s) { s = document.createElement('script'); s.id = 'scapi'; s.src = 'https://w.soundcloud.com/player/api.js'; document.head.append(s); }
  s.addEventListener('load', cb, { once: true });
  s.addEventListener('error', () => toast('No se pudo cargar el reproductor de SoundCloud'), { once: true });
}
const scOpts = '&auto_play=true&visual=true&show_comments=false&show_teaser=false&hide_related=true';
async function scPlay(t) {
  scPos = 0; scDur = 0;
  if (!t.scApi) {
    $('#title').textContent = 'Abriendo SoundCloud…';
    await SoundCloud.enrich(t);
    if (cur() !== t) return; // el usuario ya cambió de canción
    if (t.resolved) { syncMeta(t); persist(); showNow(); if (st.view === 'queue') render(); }
    else if (!/\/\/soundcloud\.com\//.test(t.scUrl)) { scReady && sc.pause(); showNow(); setPlaying(false); return toast('No pude abrir ese enlace corto. Ábrelo en el navegador y pega la dirección completa (soundcloud.com/…).'); }
  }
  const url = t.scApi || t.scUrl;
  const started = Date.now();
  setTimeout(() => { if (cur() === t && scPlayAt < started) toast('Si no empieza, pulsa ▶ en el reproductor de SoundCloud.'); }, 7000);
  loadSC(() => {
    if (sc) return sc.load(url, { auto_play: true, visual: true, show_comments: false, hide_related: true, callback: () => sc.setVolume(+$('#volume').value) });
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media'; f.title = 'Reproductor de SoundCloud';
    f.src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url) + scOpts;
    $('#scBox').append(f);
    sc = SC.Widget(f);
    const E = SC.Widget.Events;
    sc.bind(E.READY, () => { scReady = true; sc.setVolume(+$('#volume').value); });
    sc.bind(E.PLAY, () => {
      scPlayAt = Date.now(); setPlaying(true);
      sc.getDuration(d => { scDur = d / 1000; tick(); });
      sc.getCurrentSound(s => s && showSound(s));
    });
    sc.bind(E.PAUSE, () => setPlaying(false));
    sc.bind(E.PLAY_PROGRESS, e => { scPos = e.currentPosition / 1000; tick(); });
    sc.bind(E.FINISH, () => {
      scFinishAt = Date.now();
      if (cur()?.kind === 'pista') return next(true);
      // En playlists y perfiles el reproductor avanza solo; si no sigue sonando, era la última.
      setTimeout(() => { if (scPlayAt < scFinishAt) next(true); }, 2500);
    });
    sc.bind(E.ERROR, () => { toast('No se pudo reproducir en SoundCloud (¿es privada o no existe?), saltando…'); next(true); });
  });
}
// Muestra la canción que suena en SoundCloud; en pistas sueltas guarda los datos reales.
function showSound(s) {
  const t = cur(); if (!t || t.source !== 'soundcloud') return;
  const art = (s.artwork_url || s.user?.avatar_url || '').replace('-large', '-t500x500');
  if (t.kind === 'pista') {
    t.title = s.title || t.title; t.artist = s.user?.username || t.artist; t.art = art || t.art; t.duration = (s.duration || 0) / 1000;
    syncMeta(t); persist(); showNow(); if (st.view === 'queue') render();
  } else {
    $('#title').textContent = s.title || t.title;
    $('#artist').textContent = (s.user?.username || '') + ' · ' + t.title;
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title || '', artist: s.user?.username || '', artwork: art ? [{ src: art, sizes: '500x500' }] : [] });
  }
}

const cur = () => st.queue[st.idx];
function playIndex(i) {
  if (i < 0 || i >= st.queue.length) return;
  st.idx = i; persist();
  const t = cur();
  audio.pause(); if (ytReady) yt.stopVideo(); if (scReady && t.source !== 'soundcloud') sc.pause();
  document.body.classList.toggle('yt', t.source === 'youtube');
  document.body.classList.toggle('sc', t.source === 'soundcloud');
  if (t.source === 'soundcloud') scPlay(t);
  else if (t.source === 'youtube') {
    loadYT();
    const go = () => ytReady ? yt.loadVideoById(t.videoId) : setTimeout(go, 200);
    go();
  } else {
    audio.src = t.streamUrl;
    audio.play().catch(() => setPlaying(false));
  }
  showNow(); render();
}
function toggle() {
  const t = cur(); if (!t) return st.results.length && playList(st.results, 0);
  if (t.source === 'youtube') st.playing ? yt.pauseVideo() : yt.playVideo();
  else if (t.source === 'soundcloud') sc ? sc.toggle() : playIndex(st.idx);
  else if (!audio.src) playIndex(st.idx);
  else audio.paused ? audio.play() : audio.pause();
}
function next(auto) {
  if (!st.queue.length) return;
  const t = cur();
  if (!auto && t?.source === 'soundcloud' && t.kind !== 'pista' && scReady) // dentro de una playlist de SoundCloud
    return sc.getCurrentSoundIndex(i => sc.getSounds(all => i < all.length - 1 ? sc.next() : next(true)));
  if (auto && st.repeat) return playIndex(st.idx);
  let i = st.shuffle ? Math.floor(Math.random() * st.queue.length) : st.idx + 1;
  if (i >= st.queue.length) { if (auto) return setPlaying(false); i = 0; }
  playIndex(i);
}
function prev() {
  if (position() > 3) return seekTo(0);
  const t = cur();
  if (t?.source === 'soundcloud' && t.kind !== 'pista' && scReady) return sc.getCurrentSoundIndex(i => i > 0 ? sc.prev() : playIndex(Math.max(0, st.idx - 1)));
  playIndex(Math.max(0, st.idx - 1));
}
const src = () => cur()?.source;
const position = () => src() === 'youtube' ? (ytReady ? yt.getCurrentTime() : 0) : src() === 'soundcloud' ? scPos : audio.currentTime;
const duration = () => src() === 'youtube' ? (ytReady ? yt.getDuration() : 0) : src() === 'soundcloud' ? scDur : (audio.duration || cur()?.duration || 0);
function seekTo(s) { src() === 'youtube' ? yt.seekTo(s, true) : src() === 'soundcloud' ? sc?.seekTo(s * 1000) : (audio.currentTime = s); }
function setPlaying(p) {
  st.playing = p; $('#play').textContent = p ? '⏸' : '▶';
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
  clearInterval(ytTimer); if (p && cur()?.source === 'youtube') ytTimer = setInterval(tick, 500);
}
function tick() {
  const d = duration(), p = position();
  $('#cur').textContent = fmt(p); $('#dur').textContent = fmt(d);
  if (!dragging) $('#pos').value = d ? p / d * 1000 : 0;
}
function showNow() {
  const t = cur(); if (!t) return;
  $('#title').textContent = t.title; $('#artist').textContent = t.artist;
  $('#art').src = t.art || ''; document.title = `${t.title} · s0nar`;
  $('#like').classList.toggle('on', isLiked(t)); $('#like').textContent = isLiked(t) ? '♥' : '♡';
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: t.art ? [{ src: t.art, sizes: '480x480' }] : [] });
}
function playList(list, i) { st.queue = list.slice(); playIndex(i); }
function enqueue(t) { st.queue.push(t); persist(); toast('Añadida a la cola'); if (st.view === 'queue') render(); }

audio.addEventListener('play', () => setPlaying(true));
audio.addEventListener('pause', () => setPlaying(false));
audio.addEventListener('ended', () => next(true));
audio.addEventListener('timeupdate', tick);
let fails = 0;
audio.addEventListener('playing', () => fails = 0);
audio.addEventListener('error', () => {
  if (!audio.src) return;
  if (++fails >= 3) { fails = 0; setPlaying(false); return toast('Varias pistas fallaron seguidas. ¿Hay conexión?'); }
  toast('No se pudo cargar la pista, saltando…'); next(true);
});

let dragging = false;
$('#pos').addEventListener('input', () => { dragging = true; $('#cur').textContent = fmt($('#pos').value / 1000 * duration()); });
$('#pos').addEventListener('change', () => { seekTo($('#pos').value / 1000 * duration()); dragging = false; });
$('#volume').addEventListener('input', e => { audio.volume = e.target.value / 100; ytReady && yt.setVolume(+e.target.value); scReady && sc.setVolume(+e.target.value); save('vol', +e.target.value); });
$('#volume').value = load('vol', 80); audio.volume = $('#volume').value / 100;
$('#play').onclick = toggle; $('#next').onclick = () => next(); $('#prev').onclick = prev;
$('#shuffle').onclick = e => { st.shuffle = !st.shuffle; e.target.classList.toggle('on', st.shuffle); };
$('#repeat').onclick = e => { st.repeat = !st.repeat; e.target.classList.toggle('on', st.repeat); };
$('#like').onclick = () => cur() && toggleLike(cur());
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', toggle); navigator.mediaSession.setActionHandler('pause', toggle);
  navigator.mediaSession.setActionHandler('nexttrack', () => next()); navigator.mediaSession.setActionHandler('previoustrack', prev);
}
addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  if (e.code === 'ArrowRight' && e.shiftKey) next();
  if (e.code === 'ArrowLeft' && e.shiftKey) prev();
});

/* ---------- biblioteca ---------- */
const isLiked = t => st.likes.some(x => x.id === t.id);
function toggleLike(t) {
  st.likes = isLiked(t) ? st.likes.filter(x => x.id !== t.id) : [t, ...st.likes];
  persist(); showNow(); if (st.view === 'likes') render();
}
function trackMenu(t) {
  ask('Añadir «' + t.title + '»', `
    <button data-a="queue">Añadir a la cola</button>
    <button data-a="like">${isLiked(t) ? 'Quitar de' : 'Añadir a'} Me gusta</button>
    ${st.lists.map((l, i) => `<button class="ghost" data-a="list" data-i="${i}">→ ${esc(l.name)}</button>`).join('')}`, null);
  $('#dlgBody').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'queue') enqueue(t);
    if (b.dataset.a === 'like') toggleLike(t);
    if (b.dataset.a === 'list') { st.lists[b.dataset.i].tracks.push(t); persist(); toast('Añadida a ' + st.lists[b.dataset.i].name); }
    closeDlg();
  };
}

/* ---------- vistas ---------- */
const cards = list => list.length ? `<div class="grid">${list.map((t, i) => `
  <div class="card" data-i="${i}">
    <img src="${esc(t.art)}" alt="" loading="lazy"><span class="src">${{ youtube: 'YouTube', soundcloud: 'SoundCloud' }[t.source] || 'Audius'}</span>
    <button class="more" data-more="${i}" title="Más">⋯</button>
    <b>${esc(t.title)}</b><span>${esc(t.artist)}</span>
  </div>`).join('')}</div>` : '<p class="empty">No hay nada aquí todavía.</p>';
const rows = (list, mark) => list.length ? `<div class="rows">${list.map((t, i) => `
  <div class="r ${mark && i === st.idx ? 'cur' : ''}" data-i="${i}">
    <img src="${esc(t.art)}" alt="" loading="lazy"><div><b>${esc(t.title)}</b><br><span>${esc(t.artist)}</span></div>
    <span>${fmt(t.duration)}</span><button class="ghost" data-more="${i}">⋯</button>
  </div>`).join('')}</div>` : '<p class="empty">No hay nada aquí todavía.</p>';

let shown = [];
async function render() {
  const v = $('#view'); const view = st.view;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  if (view === 'home') {
    v.innerHTML = `<h3>Tendencias de la semana</h3><div class="chips">${GENRES.map(g => `<button data-g="${esc(g)}" class="${g === st.genre ? 'on' : ''}">${g === 'All' ? 'Todo' : esc(g)}</button>`).join('')}</div><h3></h3><div id="list"><p class="empty">Cargando…</p></div>`;
    try {
      shown = await Audius.trending(st.genre === 'All' ? '' : st.genre);
      if (st.view === 'home') $('#list').innerHTML = cards(shown);
    } catch (e) { $('#list').innerHTML = `<p class="notice">${esc(e.message)}</p>`; }
  } else if (view === 'search') {
    shown = st.results;
    v.innerHTML = `<h3>${st.lastQ ? 'Resultados para «' + esc(st.lastQ) + '»' : 'Busca algo arriba'}</h3>${st.results.length ? `<p><button id="playAll">▶ Reproducir todo</button></p>` : ''}${cards(shown)}`;
  } else if (view === 'likes') {
    shown = st.likes; v.innerHTML = `<h3>Me gusta</h3>${shown.length ? '<p><button id="playAll">▶ Reproducir</button></p>' : ''}${rows(shown)}`;
  } else if (view === 'queue') {
    shown = st.queue; v.innerHTML = `<h3>Cola de reproducción</h3>${shown.length ? '<p><button id="clearQ" class="ghost">Vaciar cola</button></p>' : ''}${rows(shown, true)}`;
  } else if (view.startsWith('list:')) {
    const l = st.lists[+view.slice(5)]; if (!l) return go('home');
    shown = l.tracks;
    v.innerHTML = `<h3>${esc(l.name)}</h3><p>${shown.length ? '<button id="playAll">▶ Reproducir</button> ' : ''}<button id="delList" class="ghost">Borrar playlist</button></p>${rows(shown)}`;
  } else if (window.Views?.[view]) {
    window.Views[view](v);
  } else if (view === 'settings') {
    v.innerHTML = `<h3>Ajustes</h3>
      <div class="box" style="width:auto;max-width:560px">
        ${CONFIG.youtubeKey ? `<p><b>YouTube está activado.</b> Puedes buscar en YouTube sin hacer nada más.</p><details><summary class="empty">Usar mi propia clave</summary>` : `<p><b>Búsqueda en YouTube</b>: sin clave puedes reproducir pegando el enlace de un vídeo en el buscador. Para buscar, añade una clave gratuita de YouTube Data API v3 (console.cloud.google.com).</p>`}
        <label>Clave de YouTube Data API v3<input id="ytKey" type="password" value="${esc(localStorage.getItem('ytKey') || '')}" placeholder="AIza…"></label>
        <div class="row"><button id="saveKey">Guardar</button></div>
        ${CONFIG.youtubeKey ? '</details>' : ''}
      </div>
      <p class="empty">Audius no necesita clave: millones de canciones completas, gratis y legales.</p>`;
  }
  renderLists();
}
function renderLists() {
  $('#lists').innerHTML = st.lists.map((l, i) => `<button data-list="${i}">${esc(l.name)} <span class="empty">${l.tracks.length}</span></button>`).join('');
}
function go(view) { st.view = view; render(); $('#main').scrollTop = 0; }

$('#view').addEventListener('click', e => {
  const g = e.target.closest('[data-g]'); if (g) { st.genre = g.dataset.g; return render(); }
  const m = e.target.closest('[data-more]'); if (m) return trackMenu(shown[+m.dataset.more]);
  const it = e.target.closest('[data-i]');
  if (it) return st.view === 'queue' ? playIndex(+it.dataset.i) : playList(shown, +it.dataset.i);
  if (e.target.id === 'playAll') playList(shown, 0);
  if (e.target.id === 'clearQ') { st.queue = []; st.idx = -1; persist(); render(); }
  if (e.target.id === 'delList') ask('¿Borrar esta playlist?', '', () => { st.lists.splice(+st.view.slice(5), 1); persist(); go('home'); });
  if (e.target.id === 'saveKey') { localStorage.setItem('ytKey', $('#ytKey').value.trim()); toast('Clave guardada'); }
});
document.querySelector('nav').onclick = e => e.target.dataset.view && go(e.target.dataset.view);
$('#lists').onclick = e => { const b = e.target.closest('[data-list]'); b && go('list:' + b.dataset.list); };
$('#newList').onclick = () => ask('Nombre de la nueva playlist', '<input id="listName" placeholder="Mi playlist">', () => {
  const n = $('#listName').value.trim(); if (n) { st.lists.push({ name: n, tracks: [] }); persist(); renderLists(); }
});

$('#searchForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#q').value.trim(); if (!q) return;
  const link = fromAnyUrl(q);
  if (link) {
    $('#q').value = '';
    return playList([link], 0);
  }
  st.lastQ = q; st.results = []; st.view = 'search';
  $('#view').innerHTML = '<p class="empty">Buscando…</p>';
  try { st.results = await Sources[$('#source').value].search(q); render(); }
  catch (err) { $('#view').innerHTML = `<p class="notice">${esc(err.message)}</p>`; }
});

/* ---------- diálogo y avisos ---------- */
let okFn = null;
function ask(text, body, ok) {
  $('#dlgText').textContent = text; $('#dlgBody').innerHTML = body; $('#dlgBody').onclick = null;
  okFn = ok; $('#dlgOk').hidden = !ok; $('#dialog').hidden = false;
  $('#dlgBody input')?.focus();
}
function closeDlg() { $('#dialog').hidden = true; okFn = null; }
$('#dlgCancel').onclick = closeDlg;
$('#dlgOk').onclick = () => { okFn?.(); closeDlg(); };
$('#dialog').addEventListener('keydown', e => { if (e.key === 'Enter' && okFn) $('#dlgOk').click(); if (e.key === 'Escape') closeDlg(); });
function toast(msg) {
  $('#toast')?.remove();
  const t = document.createElement('div'); t.id = 'toast'; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2500);
}

window.App = { st, persist, go, render, esc, fmt, toast, renderLists, playList };
if (cur()) showNow();
render();
}
