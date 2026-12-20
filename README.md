# s0nar — reproductor de música

App web (funciona en PC y móvil, instalable como PWA) con acceso a millones de canciones:

| Fuente | Catálogo | Necesita clave | Cómo suena |
|---|---|---|---|
| **Audius** | Millones de pistas completas (electrónica, hip-hop, lo-fi, pop independiente…) | No | Audio directo |
| **YouTube** | Prácticamente toda la música publicada | Sí, gratis (YouTube Data API v3) | Reproductor oficial incrustado |

**En línea:** https://ilargiapp.github.io/s0nar/

## Cómo arrancarla

```bash
cd s0nar
python3 -m http.server 8000
```
Abre http://localhost:8000. (Usa un servidor local: el reproductor de YouTube no funciona abriendo el archivo directamente.)

## Funciones
- Tendencias semanales por género, búsqueda en Audius o YouTube
- Cola, aleatorio, repetir, barra de progreso, volumen
- Me gusta y playlists (se guardan en el navegador)
- **Importar playlists** de otras apps (pestaña *Importar*):
  - Spotify → exporta a CSV con exportify.app
  - Apple Music, Deezer, Tidal, Amazon → exporta a CSV/TXT con tunemymusic.com
  - YouTube / YouTube Music → pega el enlace de la playlist (requiere clave de YouTube)
  - iTunes, VLC, Winamp → archivos M3U, M3U8 o XSPF
  - Cualquier lista pegada como texto: «Artista - Canción» por línea
  - Cada canción se busca en Audius (o YouTube) y se marca como encontrada, dudosa o no encontrada para revisarla antes de guardar
- Copia de seguridad: descarga y restaura todas tus playlists en un .json
- Controles del sistema / pantalla de bloqueo (Media Session) y atajos: Espacio, Shift+←/→

## Archivos
- `index.html` — estructura · `styles.css` — diseño · `app.js` — lógica del reproductor
- `import.js` — importación de playlists (lectores de CSV/M3U/XSPF/TXT y búsqueda de coincidencias)
- `sources.js` — fuentes de música; para añadir otra (p. ej. Jamendo), crea un objeto con `search(q)` que devuelva `{id, source, title, artist, art, duration, streamUrl}` y regístralo en `Sources`.

## Legalidad
No se descarga ni se extrae audio de YouTube ni SoundCloud (lo prohíben sus términos). Audius ofrece su API para esto, y YouTube se reproduce con su reproductor oficial, que debe permanecer visible.
