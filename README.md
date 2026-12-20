# s0nar — reproductor de música

App web (funciona en PC y móvil, instalable como PWA) con acceso a millones de canciones:

| Fuente | Catálogo | Necesita clave | Cómo suena |
|---|---|---|---|
| **Audius** | Millones de pistas completas (electrónica, hip-hop, lo-fi, pop independiente…) | No | Audio directo |
| **SoundCloud** | Cualquier canción, playlist o perfil público (pegando su enlace) | No | Reproductor oficial incrustado |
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
  - SoundCloud → pega los enlaces (uno por línea), o el de una playlist o perfil
  - iTunes, VLC, Winamp → archivos M3U, M3U8 o XSPF
  - Cualquier lista pegada como texto: «Artista - Canción» por línea
  - Cada canción se busca en Audius (o YouTube) y se marca como encontrada, dudosa o no encontrada para revisarla antes de guardar
- Copia de seguridad: descarga y restaura todas tus playlists en un .json
- Controles del sistema / pantalla de bloqueo (Media Session) y atajos: Espacio, Shift+←/→

## Activar la búsqueda de YouTube para todos (una sola vez)
1. Entra en https://console.cloud.google.com y crea un proyecto (p. ej. «s0nar»).
2. *APIs y servicios → Biblioteca* → busca **YouTube Data API v3** → **Habilitar**.
3. *APIs y servicios → Credenciales → Crear credenciales → Clave de API*.
4. Edita la clave: en *Restricciones de aplicaciones* elige **Sitios web** y añade `https://ilargiapp.github.io/*`; en *Restricciones de API* elige solo **YouTube Data API v3**. Guarda.
5. Pega la clave en `config.js` (`youtubeKey: 'AIza…'`) y súbelo.

Con la restricción, la clave solo funciona desde tu web aunque sea visible en el código. El cupo gratuito es de unas 100 búsquedas al día para todos los usuarios juntos (las repetidas se guardan 7 días en cada navegador y no gastan). Si se queda corto, Google permite pedir más cupo gratis desde la consola.

Sin clave, pegar un enlace de un vídeo de YouTube en el buscador lo reproduce igualmente.

## Archivos
- `index.html` — estructura · `styles.css` — diseño · `app.js` — lógica del reproductor
- `import.js` — importación de playlists (lectores de CSV/M3U/XSPF/TXT y búsqueda de coincidencias)
- `config.js` — clave de YouTube integrada (opcional)
- `sources.js` — fuentes de música; para añadir otra (p. ej. Jamendo), crea un objeto con `search(q)` que devuelva `{id, source, title, artist, art, duration, streamUrl}` y regístralo en `Sources`.

## Legalidad
No se descarga ni se extrae audio de YouTube ni SoundCloud (lo prohíben sus términos). Ambos se reproducen con sus reproductores oficiales incrustados, que permanecen visibles. SoundCloud no da acceso a su API a apps nuevas, por eso no se puede buscar dentro de SoundCloud: solo reproducir enlaces. Audius ofrece su API para esto, y YouTube se reproduce con su reproductor oficial, que debe permanecer visible.
