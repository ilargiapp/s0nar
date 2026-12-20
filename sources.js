// Fuentes de música. Cada fuente devuelve pistas con el mismo formato:
// {id, source, title, artist, art, duration, streamUrl?}
const APP_NAME = 'sonar_player';

const Audius = {
  base: 'https://api.audius.co/v1',
  map(t) {
    return {
      id: 'au:' + t.id,
      source: 'audius',
      title: t.title,
      artist: t.user?.name || '',
      art: t.artwork?.['480x480'] || t.artwork?.['150x150'] || '',
      duration: t.duration || 0,
      streamUrl: `${this.base}/tracks/${t.id}/stream?app_name=${APP_NAME}`,
    };
  },
  async get(path, params = {}) {
    const u = new URL(this.base + path);
    Object.entries({ ...params, app_name: APP_NAME }).forEach(([k, v]) => v && u.searchParams.set(k, v));
    const r = await fetch(u);
    if (!r.ok) throw new Error('Audius respondió ' + r.status);
    return (await r.json()).data || [];
  },
  async search(q) {
    return (await this.get('/tracks/search', { query: q })).filter(t => t.is_streamable !== false).map(t => this.map(t));
  },
  async trending(genre, time = 'week') {
    return (await this.get('/tracks/trending', { genre, time })).map(t => this.map(t));
  },
};

const YouTube = {
  key() { return localStorage.getItem('ytKey') || ''; },
  async search(q) {
    const key = this.key();
    if (!key) throw new Error('Añade tu clave de YouTube Data API en Ajustes para buscar en YouTube.');
    const u = new URL('https://www.googleapis.com/youtube/v3/search');
    Object.entries({ part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', maxResults: 25, q, key })
      .forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u);
    const j = await r.json();
    if (j.error) throw new Error('YouTube: ' + j.error.message);
    const txt = document.createElement('textarea');
    const dec = s => (txt.innerHTML = s, txt.value);
    return j.items.map(i => ({
      id: 'yt:' + i.id.videoId,
      source: 'youtube',
      title: dec(i.snippet.title),
      artist: dec(i.snippet.channelTitle),
      art: i.snippet.thumbnails?.high?.url || '',
      duration: 0,
      videoId: i.id.videoId,
    }));
  },
};

YouTube.playlist = async function (listId, onPage) {
  const key = this.key();
  if (!key) throw new Error('Para importar una playlist de YouTube añade tu clave de YouTube Data API en Ajustes.');
  const out = []; let pageToken = '';
  do {
    const u = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
    Object.entries({ part: 'snippet', maxResults: 50, playlistId: listId, key, pageToken }).forEach(([k, v]) => v && u.searchParams.set(k, v));
    const j = await (await fetch(u)).json();
    if (j.error) throw new Error('YouTube: ' + j.error.message);
    for (const i of j.items) {
      const s = i.snippet, id = s.resourceId?.videoId;
      if (!id || /^(Private|Deleted) video$/.test(s.title)) continue;
      out.push({ id: 'yt:' + id, source: 'youtube', title: s.title, artist: (s.videoOwnerChannelTitle || '').replace(/ - Topic$/, ''),
        art: s.thumbnails?.high?.url || s.thumbnails?.default?.url || '', duration: 0, videoId: id });
    }
    onPage?.(out.length, j.pageInfo?.totalResults);
    pageToken = j.nextPageToken;
  } while (pageToken && out.length < 1000);
  return out;
};

const Sources = { audius: Audius, youtube: YouTube };
