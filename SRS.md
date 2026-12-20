# StreamFlow Software Requirements Specification

## 1. Purpose and scope

StreamFlow is a local-first, user-owned media library and player.
It combines a C++17 backend, custom pointer/dynamic-array DSA modules, and a
vanilla HTML/CSS/JavaScript consumer interface. It does not proxy or transcode
third-party media: browsers stream directly from a selected source URL.

## 2. System architecture

- C++17 uses `cpp-httplib` and `nlohmann/json` single headers and binds only to
  `127.0.0.1:8080`.
- A shared `std::mutex` protects catalog access, DSA mutation, history,
  bookmarks, connector nodes, source state, and telemetry logs.
- `web/` contains the extracted consumer application only; there is no Figma
  studio shell, Tailwind runtime dependency, DirectX UI, or embedded VLC.
- Custom implementations provide a circular queue, min-heap, doubly linked
  episode list, linked history stack, chained hash table, and title prefix trie.
- The HTML5 video element handles MP4 and HLS.js handles HLS where native HLS
  is unavailable. External VLC/ffplay is an explicit fallback.

## 3. Functional requirements

The client provides Home, Movies, Series, Live TV/EPG, Sports, Music, Add a
Stream, Movie & TV Guide, Provider Settings, Source Status, My List, and History routes; text search; catalog
filters; light/dark theme persistence; live telemetry; and responsive
navigation. The user-owned library starts empty and contains no bundled titles
or generated title artwork. User-added posters are optional; the separate
metadata guide displays artwork returned by its enabled provider.

The optional TMDb metadata catalog is enabled by default and requires a
user-supplied API read token. It displays metadata, descriptions and provider
availability; it does not provide direct playable media. Regional availability
links are attributed to TMDb/JustWatch. A **Play** action is shown only when a
matching direct source already exists in the user's library.

The optional Jamendo catalog provides search and direct browser audio playback
for Creative Commons non-commercial tracks, requiring a user-supplied client
ID. The client displays artist/title attribution and each track's license and
does not offer downloads. Provider credentials remain in browser local storage
and are sent directly to the respective provider, not to the local backend.
Both provider integrations can be disabled. Torrent/debrid scraping, DRM or
paywall bypass, and protected stream extraction are out of scope.

Users can add a single item manually or import a public HTTPS M3U playlist or
JSON catalog feed. The browser reads the feed and sends its entries to the
local backend; provider CORS permission is required, browser cookies and login
credentials are omitted,
redirects are rejected, and feed size is limited to 5 MB. M3U group/type
metadata, episode labels, and logo URLs are used when present. JSON feeds are
top-level arrays or objects containing `items`/`streams`. Imports are
snapshots, idempotent by direct media URL, and limited to 512 library entries.
The feed URL is not stored, but imported media URLs—including any tokens they
contain—are persisted locally.

Series entries can include or derive a series grouping name, season, and
episode. Entries and user-mounted mirrors persist locally in
`data/user_catalog.json`; bookmarks and playback history persist in their
respective local data files. The app does not scrape provider pages, access
provider login portals, or extract protected media URLs. Feed entries must
contain direct browser-playable URLs; third-party CORS policy may prevent
playback.

The player supports HTML5 playback, seek/play/mute/volume/fullscreen/CC
controls, series previous/next stepping, history back, source mounting, mirror
selection, external playback, and user-triggered or automatic source failover.
Fatal media errors and a five-second startup stall request the next online
mirror from the server while retaining playback position.

The backend supports:

- `GET /api/v1/catalog[?type=&genre=&protocol=&sort=]`
- `POST /api/v1/catalog`
- `POST /api/v1/catalog/import`
- `GET /api/v1/catalog/trending`
- `GET /api/v1/search?q=`
- `GET /api/v1/media/:id`
- `GET /api/v1/stream/:id/sources`
- `POST /api/v1/stream/:id/failover`
- `POST /api/v1/stream/:id/mount`
- `GET /api/v1/buffer/status`, `POST /api/v1/buffer/tick`
- `GET /api/v1/playback/series/:id`, `POST /api/v1/playback/step`
- `GET /api/v1/history`, `POST /api/v1/history/push`,
  `POST /api/v1/history/pop`, `DELETE /api/v1/history`
- `GET /api/v1/mylist`, `POST /api/v1/mylist/toggle`
- `GET /api/v1/nodes`, `POST /api/v1/nodes`,
  `PATCH /api/v1/nodes/:id`, `POST /api/v1/nodes/ping`
- `GET /api/v1/iptv/epg`
- `GET /api/v1/telemetry`
- `POST /api/v1/player/open-external`
- `GET /api/v1/debug/dsa-state`

Static files use accurate MIME types and are confined to `web/`; decoded `..`
and absolute paths are rejected. External player and mount endpoints accept
only safe HTTP(S) URLs and launch no shell command.

## 4. Data and DSA constraints

`data/catalog.txt` contains no seeded titles; user entries are stored in the
ignored local file `data/user_catalog.json`. The backend limits the library
to `MAX_MEDIA_ITEMS` and each item to `MAX_MEDIA_SOURCES`. Core DSA modules use
custom nodes, pointers, manual index arithmetic, and explicit cleanup; STL
priority queues, queues, lists, stacks, and unordered maps are not used in
those modules.

## 5. Runtime and build

Build from the repository root with `cmd /c build.bat`. The executable is
`build\StreamServer.exe`. It serves the client, launches Edge/Chrome app mode
when available, falls back to the default browser, and shuts down its server
thread on Ctrl+C. CMake and VS Code use the same C++17 sources and workspace
root as the process working directory.

## 6. Team integration

The integration branches are `feature/packet-buffer`,
`feature/source-routing`, `feature/playback-history`, `feature/stream-lookup`,
and `feature/web-frontend`. DSA branches must preserve the public API shape in
`src/models/MediaModels.h`; frontend changes must use the JSON API rather than
duplicating backend data or logic.
