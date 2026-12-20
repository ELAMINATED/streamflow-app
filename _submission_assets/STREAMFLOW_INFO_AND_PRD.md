# StreamFlow: Project Information and Product Requirements

## Executive summary

StreamFlow is a local-first media library and direct-source player. A C++17
HTTP service owns the user's catalog, routing state, playback history, and
telemetry; a vanilla HTML/CSS/JavaScript client runs in the browser and talks
to that service over loopback. Browser playback is direct from media hosts:
StreamFlow does not proxy, transcode, scrape provider pages, or bypass DRM or
paywalls.

The project combines a small set of custom pointer- and array-based data
structures with a practical media interface: a bounded circular packet
telemetry buffer, latency-prioritized mirror routing, linked series navigation
and watch history, and custom ID/title indexes. Optional TMDb and Jamendo
integrations supply metadata and licensed music discovery, respectively;
neither is a source of general-purpose movie streams.

## Problem statement

Users may have media URLs and playlists from sources they are authorized to
use, but need one local interface to organize those entries, search them,
select mirrors, watch series in order, and inspect basic playback/source
health. A local-only backend avoids requiring a hosted account or sending the
user's library to a StreamFlow service. Provider catalogs, login pages, and
protected streams are not interchangeable with direct playable media URLs;
the importer therefore accepts feed formats rather than scraping arbitrary
provider websites.

## System architecture

```text
Browser (web/)
  ├─ Vanilla HTML/CSS/JavaScript app
  ├─ HTML5 video + locally bundled HLS.js
  ├─ IndexedDB: normalized feed snapshots, 12-hour expiry
  └─ Optional direct provider calls: TMDb metadata / Jamendo music
                 │ JSON over 127.0.0.1:8080
                 ▼
C++17 backend (src/)
  ├─ cpp-httplib server + nlohmann/json
  ├─ Shared mutex guards catalog, indexes, playback, nodes and telemetry
  ├─ Custom catalog, lookup, buffer, routing and playback structures
  └─ Local runtime persistence: data/user_catalog.json,
     data/mylist.txt, data/history.txt
```

The server binds to `127.0.0.1:8080`; it is not intended to be a LAN service.
Static files are served from `web/`, with path traversal rejected and paths
confined to that directory. Standard Windows socket libraries are linked by
the build. An explicit VLC/ffplay fallback launches a validated direct
HTTP(S) media URL; the application does not embed VLC.

The browser uses the native video implementation where available and HLS.js
for HLS playback when needed. Media bytes are fetched by the browser from the
selected source, not relayed through the backend. Consequently, source
availability, browser codec support, and source CORS headers can affect
playback.

The catalog importer accepts browser-readable M3U and JSON feeds, enforces a
5,000-entry library cap, and caches parsed snapshots in IndexedDB for 12
hours. Refresh bypasses the cache. Large M3U parsing yields between batches;
catalog views initially render 100 items and load additional items with an
IntersectionObserver sentinel. Search and category filters are applied to
the complete loaded catalog before the visible slice is reset. Logos/posters
are lazy-loaded. Feed fetching requires provider CORS permission, omits
cookies, rejects redirects, and has a 5 MB feed response limit. The backend
does not retain the feed URL; imported media URLs and browser cache contents
are local runtime data.

The optional Movie & TV Guide uses TMDb for descriptions, artwork, cast,
genres, and regional availability. Provider availability is informational;
the app only offers playback when a matching direct source is already in the
user's library. The integration uses TMDb, not IMDb. The optional Jamendo
integration searches and plays Creative Commons non-commercial tracks, shows
attribution and license details, and requires a user-provided client ID.
Provider credentials are held by the browser and sent directly to those
services. Both integrations can be disabled.

## Custom C++17 data structures and API mapping

Core DSA implementations use manual arrays and linked nodes rather than
`std::priority_queue`, `std::queue`, `std::list`, `std::stack`, or
`std::unordered_map`. `CatalogLoader` stores media items in a manually
resized dynamic array, while a shared `std::mutex` protects cross-request
access to the catalog and related structures.

| Structure | Implementation and behavior | Related API |
|---|---|---|
| Circular packet buffer | `PacketBuffer` owns a dynamic `MediaPacket[]`, advances front/rear indexes modulo capacity, and rejects enqueue when full. The backend instantiates capacity 48. Enqueue/dequeue are O(1). Buffer ticks are synthetic telemetry records; they are not packets demuxed from the media stream. | `GET /api/v1/buffer/status`, `POST /api/v1/buffer/tick` |
| Min-heap source router | `SourceRouter` owns an array-backed binary min-heap (capacity 64). Priority is reported latency plus a 100,000 ms penalty for offline sources; failing the current online root marks it offline and sifts the replacement into place in O(log n). Individual media items allow at most 8 mirrors. A sorted diagnostic snapshot uses insertion sort. | `GET /api/v1/stream/:id/sources`, `POST /api/v1/stream/:id/failover`, `POST /api/v1/stream/:id/mount` |
| Doubly linked episode chain | `PlaybackManager` builds manually allocated nodes with `previous` and `next` links, retaining head, tail, and current pointers. Previous/next movement is O(1); episodes are collected and ordered by season/episode before the chain is loaded. | `GET /api/v1/playback/series/:id`, `POST /api/v1/playback/step`; episode metadata is also included by `GET /api/v1/media/:id` |
| Linked history stack | `PlaybackManager` pushes a node at the top and pops it in O(1), with history snapshots ordered top-to-bottom. The backend persists the stack to the local history file. | `GET /api/v1/history`, `POST /api/v1/history/push`, `POST /api/v1/history/pop`, `DELETE /api/v1/history` |
| Chained hash table | `StreamLookup` indexes IDs in separately chained buckets using a DJB2-style hash. The backend creates 5,003 buckets. Exact lookup is expected O(1), subject to collisions. The table stores pointers to catalog items. | `GET /api/v1/media/:id`, catalog membership and source routes; hash statistics are included in the debug snapshot |
| Prefix trie | `StreamLookup` also indexes normalized titles in a custom trie with 37 child slots (letters, digits, and a fallback slot). Prefix traversal is O(p), followed by traversal/collection of matching descendants. | `GET /api/v1/search?q=prefix` |
| Dynamic catalog array | `CatalogLoader` owns a manually allocated `MediaItem[]`, grows it as required, and enforces the 5,000-item maximum. | `GET /api/v1/catalog`, `POST /api/v1/catalog`, `POST /api/v1/catalog/import`, `GET /api/v1/catalog/trending` |

`GET /api/v1/debug/dsa-state` returns a read-only JSON snapshot of circular
buffer slots, heap array order, the current doubly linked episode chain, the
history stack top-to-bottom, and hash bucket/collision counts. This is an API
debug snapshot, not a dedicated graphical DSA visualizer. The screenshot set
therefore includes both the Source Status interface and a separate JSON
snapshot capture.

## Product requirements document

### Goals

- Provide a local catalog and player for direct media URLs the user is
  authorized to use.
- Import browser-readable playlists/catalog feeds without scraping login
  pages or fetching protected streams.
- Make source choice, failover, series navigation, history, and runtime health
  understandable from one interface.
- Keep core educational DSA behavior visible through API diagnostics and
  project documentation.

### Functional requirements

1. **Catalog management:** list, filter, sort, search, add, and import media
   entries; support live TV, movies, series episodes, sports, and music
   categories. The maximum local library size is 5,000 entries and each item
   can carry up to 8 source mirrors.
2. **Feed import:** accept public HTTPS M3U and JSON feeds, parse titles,
   types/groups, episode metadata, `tvg-logo` posters and `group-title`
   categories when present, skip duplicate media URLs, and report CORS or
   format errors clearly. Quick-add presets are shortcuts to third-party
   public feeds, not guarantees of rights, regional availability, CORS, or
   playback.
3. **Caching and large catalogs:** cache parsed feeds in IndexedDB by feed URL
   for 12 hours; permit an explicit refresh; parse large M3U playlists in
   yielding batches; render 100 cards initially and append more on scroll.
   Search and category filters must apply across the full loaded playlist.
4. **Playback and sources:** play direct supported media URLs in HTML5 video
   with HLS.js where needed; expose mirror selection and failover; retain
   position when switching sources; support play/pause, seek, mute, volume,
   fullscreen, and captions where available. VLC/ffplay is an explicit
   optional external-player fallback.
5. **Series and history:** support previous/next episode navigation, persistent
   LIFO history, and a history-back action.
6. **Lists and provider views:** support persistent My List bookmarks, source
   status/node controls, live channel EPG, and telemetry.
7. **Optional integrations:** TMDb metadata and regional availability require
   a user-supplied TMDb read token. Jamendo discovery/playback requires a
   client ID. Provider responses are not represented as playable media unless
   the user already has a matching direct source.
8. **Diagnostics:** expose backend DSA state and operational telemetry as
   JSON/API views so the app's custom structures can be demonstrated and
   inspected.

### Non-functional requirements

- **Local-only backend:** bind only to `127.0.0.1:8080`; do not expose the
  service on a LAN interface.
- **Concurrency:** guard shared mutable backend state with a mutex and use a
  bounded server worker pool.
- **Reliability:** validate media/source inputs; reject unsafe URL schemes and
  path traversal; preserve local state across restart; shut down cleanly on
  Ctrl+C.
- **Performance:** avoid blocking the browser during large playlist parsing;
  limit initial DOM rendering to 100 cards and lazy-load artwork.
- **Privacy:** keep runtime catalog, history, and bookmarks local. Do not send
  browser-held provider credentials to the local backend.
- **Compatibility:** build as C++17 on Windows with the repository's build
  script; use a current Edge or Chrome browser. VLC/ffplay are optional.
- **Observability:** expose buffer, nodes, telemetry, and DSA snapshots without
  claiming synthetic buffer telemetry is real network packet capture.

### Security and browser constraints

- The backend is a local application, not a general-purpose remote proxy.
- Static paths are confined to `web/`; traversal paths are rejected.
- Mount and external-player actions validate direct HTTP(S) URLs and avoid
  shell-command construction.
- Feed imports run in the browser, omit cookies/credentials, reject redirects,
  require source CORS permission, and are limited to 5 MB per response.
- A provider watch page, account/login portal, DRM-protected item, or
  paywalled page is not a supported direct media source. A source must expose
  a browser-playable HLS manifest or supported media file.
- Quick-add feeds are external third-party lists. The user must confirm they
  are authorized to use their selected sources; availability and rights may
  vary.
- TMDb/Jamendo credentials and imported URLs are browser/local-machine data.
  Tokens embedded in URLs are used as supplied and may be persisted with
  imported media entries.

### Key user flows

1. **Add a source:** open Add Media, paste a public M3U/JSON feed or select a
   compatible preset, import the cached or refreshed snapshot, and review
   imported entries. If the browser blocks the feed for CORS, show a clear
   actionable error rather than silently returning an empty catalog.
2. **Find and play media:** search by title prefix or browse/filter the
   catalog; choose a card; play a direct source; observe buffer/source state;
   switch or fail over to another mirror if the active one fails.
3. **Watch a series:** open an episode, load its series chain, and step to the
   previous or next episode. Use history-back to return to the prior item.
4. **Use optional catalogs:** configure TMDb or Jamendo credentials in Provider
   Settings. Browse TMDb details and availability, or play Jamendo
   non-commercial licensed tracks. Disable or clear either integration when
   not needed.
5. **Inspect runtime:** open Source Status and telemetry, then request
   `/api/v1/debug/dsa-state` to inspect the backend's DSA snapshot.

### API inventory

| Method | Route | Product capability |
|---|---|---|
| GET / POST | `/api/v1/catalog` | Filter/sort catalog; add one item |
| POST | `/api/v1/catalog/import` | Batch-import normalized feed items |
| GET | `/api/v1/catalog/trending` | Return featured user entries |
| GET | `/api/v1/search?q=` | Title-prefix search |
| GET | `/api/v1/media/:id` | Exact lookup and linked episode metadata |
| GET | `/api/v1/stream/:id/sources` | Return prioritized mirrors |
| POST | `/api/v1/stream/:id/failover` | Penalize failed mirror and choose next |
| POST | `/api/v1/stream/:id/mount` | Add a validated source mirror |
| GET / POST | `/api/v1/buffer/status`, `/api/v1/buffer/tick` | Inspect/update circular-buffer telemetry |
| GET | `/api/v1/playback/series/:id` | Load a linked episode chain |
| POST | `/api/v1/playback/step` | Step to the previous or next episode |
| GET / POST / DELETE | `/api/v1/history`, `/api/v1/history/push`, `/api/v1/history/pop` | Read/push/pop/clear history |
| GET / POST | `/api/v1/mylist`, `/api/v1/mylist/toggle` | Read/toggle bookmarks |
| GET / POST / PATCH | `/api/v1/nodes`, `/api/v1/nodes/ping`, `/api/v1/nodes/:id` | Inspect and manage connector nodes |
| GET | `/api/v1/iptv/epg` | Read channel schedule |
| GET | `/api/v1/telemetry` | Read backend/node/log telemetry |
| POST | `/api/v1/player/open-external` | Request validated VLC/ffplay playback |
| GET | `/api/v1/debug/dsa-state` | Read DSA diagnostic snapshot |

### Roadmap

- Add automated integration coverage for M3U parsing, CORS failure reporting,
  IndexedDB expiry/refresh, and 5,000-entry incremental rendering.
- Improve diagnostic presentation while keeping the JSON DSA endpoint as the
  canonical state snapshot.
- Add explicit import preview/deduplication summaries and clearer source-rights
  guidance before persistence.
- Add optional health checks for configured mirrors without routing media
  through the backend.
- Preserve the local-only security boundary if any future remote mode is
  considered; remote access would require a separate threat model and explicit
  authentication design.

## Slide-by-slide presentation guide

The images are saved in `_submission_assets/screenshots/` at a 1440 × 900 CSS
viewport and 2× device scale. The app has no configured TMDb or Jamendo
credentials in this capture environment, so provider screens show the real
setup/empty states instead of fabricated provider results.

| Slide | Screenshot | Suggested talking points |
|---|---|---|
| 1 — Home catalog | `01-home-catalog.png` | Local-first catalog shell, navigation, user library, and entry points into discovery and playback. The capture contains local demo/runtime data and is not a claim that the source repository ships with a title catalog. |
| 2 — Prefix-trie search | `02-prefix-trie-search.png` | Prefix search calls the backend trie; normalized title prefixes return matching entries. Explain that search is distinct from a full-text web/provider search. |
| 3 — Series and mirrors | `03-media-details-series.png` | The capture is the actual `/api/v1/media/:id` JSON response, including series episode metadata and mirror records; the browser application does not currently have a dedicated graphical DSA detail visualizer. |
| 4 — Player and buffer | `04-active-player-buffer.png` | HTML5 video/HLS.js playback, source selection/failover controls, and buffer status. The buffer ticks shown by this product are synthetic telemetry, not demuxed network packets. |
| 5 — Importer | `05-add-media-importer.png` | M3U/JSON import, 5,000-item limit, feed URL handling, CORS requirement, quick-add directory, IndexedDB cache/refresh, and incremental grid rendering. |
| 6 — Provider settings | `06-provider-settings.png` | TMDb token and Jamendo client ID are optional user configuration; credentials are stored in browser local storage and sent directly to the respective provider. |
| 7 — TMDb movie/TV guide | `07-tmdb-movie-tv-guide.png` | TMDb metadata and regional availability are optional; no token is configured in the capture, so the real setup state is shown. Availability is informational and does not create a stream URL. |
| 8 — Jamendo music | `08-jamendo-music.png` | Jamendo provides licensed non-commercial music discovery/playback after client ID setup; no client ID is configured for this capture, so no tracks are fabricated. |
| 9 — Watchlist and history | `09-watchlist-history.png` and `09b-watch-history.png` | My List bookmarks and the persistent linked-stack watch history are separate local features. The capture script removes its temporary bookmark and the demo data is restored after capture. |
| 10 — Telemetry and DSA | `10-telemetry-dsa-debug.png` and `11-dsa-debug-api-snapshot.png` | Source Status shows connector nodes and telemetry. The companion JSON capture demonstrates the `/api/v1/debug/dsa-state` structure; it is not an in-app graphical DSA visualizer. |

Additional captures are available as `01b-movies-categories-trending.png` and
`11-dsa-debug-api-snapshot.png`. The temporary playback sample used during
capture was a public Tears of Steel HLS demo manifest; it is removed from the
local catalog during cleanup.
