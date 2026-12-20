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
Selecting a guide title opens an on-demand detail page with metadata, cast,
genres, and an explicit regional-availability action. Title details and
availability responses are cached in browser memory per session; the catalog
does not issue detail requests for every displayed card. The integration uses
TMDb rather than IMDb. IMDb Graph API access requires an approved AWS Data
Exchange subscription and credentials and is not configured by this client.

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
snapshots, idempotent by direct media URL, and limited to 5,000 library entries.
M3U parsing yields between line batches so large playlists do not monopolize
the browser UI. The importer reads `tvg-logo` posters and `group-title`
categories and reports browser CORS failures with guidance.
The Add Media view shows a curated, non-exhaustive source directory with
source-page and available-feed links. Quick-add presets cover public Pluto TV
and Samsung TV Plus feeds, IPTV-org movies and entertainment categories, and
Pakistan channels. The directory also lists Internet Archive and Wikimedia
Commons direct-media sources and the existing Jamendo and TMDb integrations.
The Plex preset is disabled unless the user supplies an authorized feed,
because a public playlist inspected for this integration embedded an access
token. Compatible source types also include browser-readable M3U and JSON
catalogs and direct HLS/MP4 media URLs.
Normalized feed entries are cached in IndexedDB by feed URL for 12 hours;
**Refresh Feed** bypasses the cache. Library grids render 100 items initially
and append another 100 when an IntersectionObserver sentinel approaches the
viewport. Search and category filters operate over the complete loaded catalog
before resetting the visible slice, and channel artwork uses lazy loading.
The feed URL is not stored by the backend, but the browser's IndexedDB cache
stores the URL locally; imported media URLs—including any tokens they
contain—are also persisted locally.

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
