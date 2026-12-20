(function () {
  "use strict";

  const NAV = [
    { id: "home", label: "Home", icon: "⌂", group: "Discover" },
    { id: "discover", label: "Movie & TV guide", icon: "◎" },
    { id: "movies", label: "Movies", icon: "▣" },
    { id: "series", label: "Series", icon: "▤" },
    { id: "live", label: "Live TV", icon: "◉", group: "Library" },
    { id: "sports", label: "Sports", icon: "⌁" },
    { id: "music", label: "Music", icon: "♫" },
    { id: "add", label: "Add a stream", icon: "+" },
    { id: "sources", label: "Source status", icon: "⌁" },
    { id: "providers", label: "Provider settings", icon: "⚙" },
    { id: "mylist", label: "My List", icon: "♡" },
    { id: "history", label: "History", icon: "◷" }
  ];

  const PROVIDER_SETTINGS_KEY = "streamflow_providers_v1";
  const MAX_IMPORT_ENTRIES = 5000;
  const M3U_PARSE_CHUNK_LINES = 1000;
  const MEDIA_GRID_BATCH_SIZE = 100;
  const FEED_CACHE_DATABASE = "streamflow-provider-feeds";
  const FEED_CACHE_STORE = "feeds";
  const FEED_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
  const QUICK_CATALOG_PRESETS = [
    {
      id: "pluto",
      label: "Pluto TV (Free Movies & TV)",
      url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_all.m3u",
      sourcePage: "https://github.com/BuddyChewChew/app-m3u-generator",
      format: "M3U · all listed regions",
      sourceNote: "Community-maintained FAST channel list; provider availability is regional."
    },
    {
      id: "plex",
      label: "Plex Live TV (Free Channels)",
      sourcePage: "https://www.plex.tv/live-tv/",
      format: "Your own authorized M3U",
      sourceNote: "No token-free public M3U was verified; use a feed from your own authorized account.",
      unavailable: "No token-free public Plex M3U was verified. Add a playlist URL you are authorized to use."
    },
    {
      id: "samsung",
      label: "Samsung TV Plus (Free Channels)",
      url: "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_all.m3u",
      sourcePage: "https://github.com/BuddyChewChew/app-m3u-generator",
      format: "M3U · all listed regions",
      sourceNote: "Community-maintained FAST channel list; provider availability is regional."
    },
    {
      id: "iptv-movies",
      label: "IPTV-org Public Movies & Entertainment",
      url: "https://iptv-org.github.io/iptv/categories/movies.m3u",
      additionalUrls: ["https://iptv-org.github.io/iptv/categories/entertainment.m3u"],
      sourcePage: "https://github.com/iptv-org/iptv/blob/master/PLAYLISTS.md",
      format: "M3U · Movies + Entertainment",
      sourceNote: "Community-submitted stream links; verify rights and availability for your region."
    },
    {
      id: "iptv-pakistan",
      label: "IPTV-org Pakistan Channels",
      url: "https://iptv-org.github.io/iptv/countries/pk.m3u",
      sourcePage: "https://github.com/iptv-org/iptv/blob/master/PLAYLISTS.md",
      format: "M3U · Pakistan",
      sourceNote: "Community-submitted stream links; verify rights and availability for your region."
    }
  ];
  const ADDITIONAL_PUBLIC_SOURCES = [
    {
      label: "Internet Archive · Moving Image Archive",
      sourcePage: "https://archive.org/details/movies",
      format: "Direct MP4 media URL",
      sourceNote: "Use direct files from public-domain or openly licensed item pages; the archive page itself is not a stream."
    },
    {
      label: "Wikimedia Commons · Video",
      sourcePage: "https://commons.wikimedia.org/wiki/Category:Videos",
      format: "Direct browser-supported media URL",
      sourceNote: "Check each file's license and use its direct media URL rather than the file-description page."
    },
    {
      label: "Jamendo",
      sourcePage: "https://developer.jamendo.com/v3.0",
      format: "Creative Commons music API",
      sourceNote: "Use the Music page with a Jamendo client ID; track license and attribution are shown."
    },
    {
      label: "TMDb",
      sourcePage: "https://developer.themoviedb.org/docs",
      format: "Movie/TV metadata only",
      sourceNote: "Provides descriptions, artwork, and provider availability; it does not supply playable streams."
    }
  ];
  const defaultProviderSettings = {
    tmdbEnabled: true,
    tmdbToken: "",
    region: "US",
    jamendoEnabled: true,
    jamendoClientId: ""
  };
  function loadProviderSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROVIDER_SETTINGS_KEY) || "{}");
      const region = String(saved.region == null ? "" : saved.region).trim().toUpperCase();
      return {
        tmdbEnabled: typeof saved.tmdbEnabled === "boolean"
          ? saved.tmdbEnabled : defaultProviderSettings.tmdbEnabled,
        tmdbToken: typeof saved.tmdbToken === "string" ? saved.tmdbToken : "",
        region: /^[A-Z]{2}$/.test(region) ? region : defaultProviderSettings.region,
        jamendoEnabled: typeof saved.jamendoEnabled === "boolean"
          ? saved.jamendoEnabled : defaultProviderSettings.jamendoEnabled,
        jamendoClientId: typeof saved.jamendoClientId === "string"
          ? saved.jamendoClientId : ""
      };
    } catch (_) {
      return Object.assign({}, defaultProviderSettings);
    }
  }

  const state = {
    route: "home",
    genre: "",
    sort: "trending",
    protocol: "",
    catalogGridSearch: "",
    dark: localStorage.getItem("streamflow_theme_v1") === "dark",
    catalog: [],
    mediaGridCounter: 0,
    mediaGridData: new Map(),
    mediaGridObserver: null,
    feedCacheDbPromise: null,
    providerAdditionalUrls: [],
    heroItems: [],
    heroIndex: 0,
    savedIds: new Set(),
    logs: [],
    telemetry: null,
    playerMedia: null,
    playerSources: [],
    selectedSourceId: "",
    hls: null,
    videoErrorHandler: null,
    failoverBusy: false,
    failoverCount: 0,
    promotedId: "",
    playerTime: 0,
    lastPlayed: null,
    lastProgress: 0,
    historyCount: 0,
    seriesEpisodes: [],
    bufferTimer: null,
    startupTimer: null,
    heroTimer: null,
    searchTimer: null,
    telemetryTimer: null,
    providers: loadProviderSettings(),
    discoverQuery: "",
    discoverType: "all",
    discoverPage: 1,
    discoverItems: [],
    selectedTitle: null,
    titleReturnRoute: "discover",
    tmdbDetailCache: new Map(),
    tmdbAvailabilityCache: new Map(),
    musicQuery: "",
    musicOffset: 0,
    musicTracks: [],
    musicSkipped: 0
  };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const text = (value) => String(value == null ? "" : value);
  const escapeHtml = (value) => text(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function renderPoster(item, className) {
    const url = text(item.posterUrl).trim();
    if (!/^https?:\/\//i.test(url)) return "";
    return '<img class="user-poster ' + className + '" src="' +
      escapeHtml(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer">';
  }

  async function api(path, options) {
    const config = Object.assign({ headers: {} }, options || {});
    if (config.body && typeof config.body !== "string") {
      config.headers["Content-Type"] = "application/json";
      config.body = JSON.stringify(config.body);
    }
    const response = await fetch(path, config);
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      payload = { error: "The server returned an invalid response." };
    }
    if (!response.ok) throw new Error(payload.error || "Request failed (" + response.status + ")");
    return payload;
  }

  function showToast(message, kind) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.innerHTML = '<span class="toast-mark">' + (kind === "error" ? "!" : "✦") +
      '</span><span class="toast-message">' + escapeHtml(message) +
      '</span><button aria-label="Dismiss notification">×</button>';
    $("#toast-container").appendChild(toast);
    const dismiss = () => {
      if (!toast.isConnected) return;
      toast.classList.add("removing");
      window.setTimeout(() => toast.remove(), 230);
    };
    $("button", toast).addEventListener("click", dismiss);
    window.setTimeout(dismiss, 4200);
  }

  function setTheme() {
    $("#sf-app-root").classList.toggle("sf-dark", state.dark);
    $("#theme-glyph").textContent = state.dark ? "☀" : "☾";
    localStorage.setItem("streamflow_theme_v1", state.dark ? "dark" : "light");
  }

  function renderNavigation() {
    const nav = $("#sidebar-nav");
    nav.innerHTML = NAV.map((item, index) => {
      const group = item.group ? '<div class="nav-caption">' + escapeHtml(item.group) + '</div>' : "";
      const active = state.route === item.id;
      return group + '<button class="nav-link ' + (active ? "active" : "") +
        '" data-nav="' + item.id + '" style="--stagger:' + index + '">' +
        '<span class="nav-icon">' + item.icon + '</span><span>' +
        escapeHtml(item.label) + '</span>' +
        (item.id === "mylist" && state.savedIds.size
          ? '<span class="nav-count">' + state.savedIds.size + '</span>' : "") +
        '</button>';
    }).join("");
  }

  function mediaCard(item, index) {
    const saved = state.savedIds.has(item.id);
    const tag = item.type === "live" ? '<span class="live-tag">● LIVE</span>' :
      (item.resolution ? '<span>' + escapeHtml(item.resolution) + '</span>' : "");
    const poster = renderPoster(item, "poster-image");
    return '<article class="media-card" style="--stagger:' + Math.min(index, 16) + '">' +
      (poster ? '<button class="poster-wrap" data-play="' + escapeHtml(item.id) +
        '" aria-label="Play ' + escapeHtml(item.title) + '">' + poster +
        '<span class="poster-overlay"><span class="poster-badge">' +
        escapeHtml(item.genre || item.type) + '</span><span class="poster-play">▶</span></span></button>' :
        '<button class="media-play" data-play="' + escapeHtml(item.id) +
        '" aria-label="Play ' + escapeHtml(item.title) + '">▶ Play</button>') +
      '<div class="card-body"><div class="card-title-row"><h3 class="card-title">' +
      escapeHtml(item.title) + '</h3><button class="save-button ' +
      (saved ? "saved" : "") + '" data-save="' + escapeHtml(item.id) +
      '" aria-label="' + (saved ? "Remove from" : "Add to") +
      ' My List">' + (saved ? "♥" : "♡") + '</button></div>' +
      '<div class="card-meta"><span>' + [item.year, item.genre || item.type]
        .filter(Boolean).map(escapeHtml).join(" · ") + '</span>' +
      (Number(item.rating) > 0 ? '<span class="rating">★ ' +
        Number(item.rating).toFixed(1) + '</span>' : '') + '</div>' +
      '<div class="card-foot">' + tag + '<span>' +
      Number(item.sourceCount || (item.sources || []).length) + ' sources</span></div></div></article>';
  }

  function mediaGrid(items) {
    if (!items || !items.length) {
      return '<div class="empty-state"><strong>Nothing here yet</strong>' +
        'Add a direct media source to populate this view.' +
        '<br><button class="button button-primary button-small" data-nav="add">Add a stream</button></div>';
    }
    const gridId = String(++state.mediaGridCounter);
    const visible = Math.min(MEDIA_GRID_BATCH_SIZE, items.length);
    state.mediaGridData.set(gridId, { items: items, visible: visible, loading: false });
    const cards = items.slice(0, visible).map((item, index) =>
      mediaCard(item, index)).join("");
    if (items.length <= visible) return '<div class="media-grid">' + cards + '</div>';
    window.setTimeout(observeMediaGridSentinels, 0);
    const sentinel = "IntersectionObserver" in window
      ? '<div class="media-grid-sentinel" data-grid-sentinel="' + gridId +
        '" role="status">Showing ' + visible + ' of ' + items.length +
        ' · scroll to load more</div>'
      : '<button class="media-grid-sentinel" data-action="load-more-grid" data-grid-id="' +
        gridId + '">Load 100 more · ' + visible + ' of ' + items.length + '</button>';
    return '<div class="media-grid" data-media-grid="' + gridId + '">' +
      cards + '</div>' + sentinel;
  }

  function resetMediaGridPagination() {
    if (state.mediaGridObserver) state.mediaGridObserver.disconnect();
    state.mediaGridObserver = null;
    state.mediaGridData.clear();
    state.mediaGridCounter = 0;
  }

  function loadMoreMediaGrid(gridId) {
    const gridState = state.mediaGridData.get(String(gridId));
    const grid = $('.media-grid[data-media-grid="' + gridId + '"]');
    const sentinel = $('.media-grid-sentinel[data-grid-sentinel="' + gridId +
      '"], .media-grid-sentinel[data-grid-id="' + gridId + '"]');
    if (!gridState || !grid || gridState.loading) return;
    gridState.loading = true;
    const start = gridState.visible;
    const end = Math.min(start + MEDIA_GRID_BATCH_SIZE, gridState.items.length);
    const cards = gridState.items.slice(start, end).map((item, index) =>
      mediaCard(item, start + index)).join("");
    grid.insertAdjacentHTML("beforeend", cards);
    gridState.visible = end;
    gridState.loading = false;
    const catalogCount = $("#catalog-grid-count");
    if (catalogCount && grid.closest("#catalog-grid-region")) {
      catalogCount.textContent = "Showing " + end + " of " +
        gridState.items.length + " matching stream" +
        (gridState.items.length === 1 ? "" : "s");
    }
    if (!sentinel) return;
    if (end >= gridState.items.length) {
      sentinel.remove();
      state.mediaGridData.delete(String(gridId));
      return;
    }
    if (sentinel.tagName === "BUTTON") {
      sentinel.textContent = "Load 100 more · " + end + " of " + gridState.items.length;
    } else {
      sentinel.textContent = "Showing " + end + " of " + gridState.items.length +
        " · scroll to load more";
    }
  }

  function observeMediaGridSentinels() {
    if (!("IntersectionObserver" in window)) return;
    if (!state.mediaGridObserver) {
      state.mediaGridObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            loadMoreMediaGrid(entry.target.dataset.gridSentinel);
          }
        });
      }, { root: $("#page-content"), rootMargin: "360px 0px" });
    }
    $$(".media-grid-sentinel[data-grid-sentinel]").forEach((sentinel) => {
      if (sentinel.dataset.observed) return;
      sentinel.dataset.observed = "true";
      state.mediaGridObserver.observe(sentinel);
    });
  }

  function sectionHead(title, note, action) {
    return '<div class="section-head"><div><h2>' + escapeHtml(title) + '</h2><p>' +
      escapeHtml(note || "") + '</p></div>' +
      (action ? '<button class="section-link" data-nav="' + action + '">' +
        (action === "add" ? "Add a stream +" : "See all →") + '</button>' : "") +
      '</div>';
  }

  function renderHero(item, index) {
    if (!item) return "";
    const meta = [item.year, item.genre, item.resolution]
      .filter(Boolean).map(escapeHtml).join(" <span>·</span> ");
    return '<section class="hero" id="hero"><div class="hero-art" id="hero-art">' +
      renderPoster(item, "hero-poster") + '</div><div class="hero-content">' +
      '<div class="eyebrow">YOUR LIBRARY</div><h1 id="hero-title">' +
      escapeHtml(item.title) + '</h1><p id="hero-description">' +
      escapeHtml(item.description || "Your library, collected in one place.") +
      '</p><div class="hero-meta">' + meta +
      (Number(item.rating) > 0 ? '<span>★ ' + Number(item.rating).toFixed(1) + '</span>' : '') +
      '</div><div class="hero-controls"><button class="button button-primary" data-play="' +
      escapeHtml(item.id) + '">▶ <span>Play</span></button><button class="button button-quiet" data-nav="add">Add a stream</button>' +
      '<div class="hero-dots">' + state.heroItems.slice(0, 5).map((_, dot) =>
        '<button aria-label="Featured item ' + (dot + 1) + '" data-hero-dot="' + dot +
        '" class="' + (dot === index ? "active" : "") + '"></button>').join("") +
      '</div></div></div></section>';
  }

  function updateHero(index) {
    if (!state.heroItems.length) return;
    state.heroIndex = (index + state.heroItems.length) % state.heroItems.length;
    const item = state.heroItems[state.heroIndex];
    const art = $("#hero-art");
    if (!art) return;
    art.style.opacity = "0";
    window.setTimeout(() => {
      if (!$("#hero")) return;
      art.innerHTML = renderPoster(item, "hero-poster");
      $("#hero-title").textContent = item.title;
      $("#hero-description").textContent = item.description || "Your library, collected in one place.";
      const meta = $(".hero-meta");
      meta.innerHTML = [item.year, item.genre, item.resolution]
        .filter(Boolean).map(escapeHtml).join(" <span>·</span> ") +
        (Number(item.rating) > 0 ? '<span>★ ' + Number(item.rating).toFixed(1) + '</span>' : '');
      const play = $('.hero [data-play]');
      if (play) play.dataset.play = item.id;
      $$(".hero-dots button").forEach((dot, dotIndex) =>
        dot.classList.toggle("active", dotIndex === state.heroIndex));
      art.style.opacity = "1";
    }, 170);
  }

  async function renderHome() {
    const [catalog, saved, history] = await Promise.all([
      api("/api/v1/catalog"),
      api("/api/v1/mylist"),
      api("/api/v1/history")
    ]);
    state.catalog = catalog.items || [];
    state.heroItems = state.catalog.slice(0, 5);
    state.heroIndex = 0;
    state.savedIds = new Set((saved.items || []).map((item) => item.id));
    state.historyCount = (history.items || []).length;
    renderNavigation();
    if (state.heroTimer) clearInterval(state.heroTimer);
    if (!state.catalog.length) {
      $("#page-content").innerHTML = '<div class="page-transition"><section class="hero">' +
        '<div class="hero-content"><div class="eyebrow">YOUR LIBRARY</div>' +
        '<h1>Streaming, your way.</h1><p>Add direct media URLs you are authorized to use. ' +
        'Your library will appear here.</p><button class="button button-primary" data-nav="add">Add a stream</button>' +
        '</div></section><section class="content-section">' +
        sectionHead("Your library is empty", "Add direct, browser-playable media URLs to build your collection.") +
        '</section></div>';
      return;
    }
    const featured = state.heroItems[0];
    const recent = (history.items || []).slice(0, 4).map((entry) =>
      state.catalog.find((item) => item.id === entry.id)).filter(Boolean);
    $("#page-content").innerHTML = '<div class="page-transition">' +
      renderHero(featured, 0) +
      sectionHead("Your library", state.catalog.length + " user-added stream" +
        (state.catalog.length === 1 ? "" : "s"), "add") +
      mediaGrid(state.catalog) +
      (recent.length ? sectionHead("Pick up where you left off", "Your recent watch history", "history") +
        mediaGrid(recent) : "") + '</div>';
    if (state.heroItems.length > 1) state.heroTimer = window.setInterval(() => {
      if (state.route === "home" && state.heroItems.length > 1) {
        updateHero(state.heroIndex + 1);
      }
    }, 6800);
  }

  function routeTitle() {
    const route = NAV.find((item) => item.id === state.route);
    return route ? route.label : "StreamFlow";
  }

  function persistProviderSettings() {
    localStorage.setItem(PROVIDER_SETTINGS_KEY, JSON.stringify(state.providers));
  }

  function httpsUrl(value, allowedHosts) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:") return "";
      if (allowedHosts && !allowedHosts.some((host) =>
        url.hostname === host || url.hostname.endsWith("." + host))) return "";
      return url.href;
    } catch (_) {
      return "";
    }
  }

  async function providerRequest(url) {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer"
    });
    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      throw new Error("The provider returned an invalid response.");
    }
    if (!response.ok) {
      throw new Error(payload && payload.status_message
        ? payload.status_message : "Provider request failed (" + response.status + ").");
    }
    return payload;
  }

  async function tmdbRequest(path) {
    if (!state.providers.tmdbEnabled) throw new Error("Movie and TV discovery is turned off.");
    if (!state.providers.tmdbToken.trim()) throw new Error("Add a TMDb API read token in Provider settings.");
    const url = new URL("https://api.themoviedb.org/3/" + path.replace(/^\/+/, ""));
    const response = await fetch(url.href, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: "Bearer " + state.providers.tmdbToken.trim()
      },
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer"
    });
    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      throw new Error("TMDb returned an invalid response.");
    }
    if (!response.ok) {
      throw new Error(payload && payload.status_message
        ? payload.status_message : "TMDb request failed (" + response.status + ").");
    }
    return payload;
  }

  function normalizedMediaType(type) {
    if (type === "movie") return "movie";
    if (type === "tv" || type === "series") return "series";
    return "";
  }

  function matchingLibraryItem(title, year, type) {
    const normalizedTitle = text(title).trim().toLocaleLowerCase();
    const normalizedType = normalizedMediaType(type);
    if (!normalizedTitle || !normalizedType) return null;
    return state.catalog.find((item) => {
      if (text(item.title).trim().toLocaleLowerCase() !== normalizedTitle) return false;
      if (item.type !== normalizedType) return false;
      return !year || !item.year || text(item.year).slice(0, 4) === text(year).slice(0, 4);
    }) || null;
  }

  async function cachedTmdbRequest(cache, key, path) {
    if (cache.has(key)) return cache.get(key);
    const request = tmdbRequest(path);
    cache.set(key, request);
    try {
      return await request;
    } catch (error) {
      cache.delete(key);
      throw error;
    }
  }

  function loadTmdbTitleDetails(kind, id) {
    const key = kind + ":" + id;
    return cachedTmdbRequest(
      state.tmdbDetailCache,
      key,
      kind + "/" + encodeURIComponent(id) + "?append_to_response=credits"
    );
  }

  function openTitleDetails(kind, id, title) {
    if (state.route !== "title") state.titleReturnRoute = state.route;
    state.selectedTitle = { kind: kind, id: Number(id), title: text(title) };
    state.route = "title";
    return renderPage();
  }

  function closeTitleDetails() {
    state.selectedTitle = null;
    state.route = state.titleReturnRoute || "discover";
    return renderPage();
  }

  function tmdbPoster(path) {
    if (!path || !/^\/[A-Za-z0-9_./-]+$/.test(path)) return "";
    return "https://image.tmdb.org/t/p/w500" + path;
  }

  function tmdbCard(item, index) {
    const type = item.media_type || (state.discoverType === "all" ? "movie" : state.discoverType);
    if (type !== "movie" && type !== "tv") return "";
    const title = item.title || item.name || "Untitled";
    const year = text(item.release_date || item.first_air_date).slice(0, 4);
    const local = matchingLibraryItem(title, year, type);
    const poster = tmdbPoster(item.poster_path);
    const overview = text(item.overview);
    const detailKind = type === "tv" ? "tv" : "movie";
    const detailAttrs = 'data-title-detail-kind="' + detailKind +
      '" data-title-detail-id="' + Number(item.id) +
      '" data-title-detail-title="' + escapeHtml(title) + '"';
    return '<article class="media-card provider-media-card tmdb-card" ' + detailAttrs +
      ' style="--stagger:' + Math.min(index, 16) + '">' +
      '<div class="tmdb-card-art">' +
      (poster ? '<img class="provider-poster" src="' + escapeHtml(poster) +
        '" alt="" loading="lazy" referrerpolicy="no-referrer">' :
        '<div class="tmdb-no-artwork">No artwork available</div>') +
      '<div class="tmdb-hover-actions">' +
      (local ? '<button class="button button-primary button-small" data-play="' +
        escapeHtml(local.id) + '">Play</button>' :
        '<button class="button button-quiet button-small" data-nav="add">Add source</button>') +
      '<button class="button button-quiet button-small" ' + detailAttrs + '>Details</button></div></div>' +
      '<div class="card-body"><div class="card-title-row"><h3 class="card-title">' +
      '<button class="tmdb-title-button" ' + detailAttrs + '>' + escapeHtml(title) + '</button></h3>' +
      (Number(item.vote_average) > 0 ? '<span class="rating">★ ' +
        Number(item.vote_average).toFixed(1) + '</span>' : "") + '</div>' +
      '<div class="card-meta"><span>' + escapeHtml(year) + '</span><span>' +
      (type === "tv" ? "TV series" : "Movie") + '</span></div>' +
      (overview ? '<p class="provider-overview">' + escapeHtml(overview) + '</p>' : "") +
      '</div></article>';
  }

  async function renderTitleDetails() {
    const selected = state.selectedTitle;
    if (!selected || !Number.isFinite(selected.id)) {
      state.route = "discover";
      return renderDiscover(false);
    }
    const page = $("#page-content");
    try {
      const details = await loadTmdbTitleDetails(selected.kind, selected.id);
      const title = details.title || details.name || selected.title;
      const date = details.release_date || details.first_air_date || "";
      const year = text(date).slice(0, 4);
      const isMovie = selected.kind === "movie";
      const local = matchingLibraryItem(title, year, isMovie ? "movie" : "tv");
      const poster = tmdbPoster(details.poster_path);
      const backdrop = tmdbPoster(details.backdrop_path);
      const genres = (details.genres || []).map((genre) => genre.name).filter(Boolean);
      const cast = details.credits && Array.isArray(details.credits.cast)
        ? details.credits.cast.slice(0, 8).map((person) => person.name).filter(Boolean)
        : [];
      const runtime = isMovie
        ? Number(details.runtime || 0)
        : Number((details.episode_run_time || [])[0] || 0);
      const metadata = [
        year,
        isMovie ? (runtime ? runtime + " min" : "") : (runtime ? runtime + " min/episode" : ""),
        Number(details.vote_average) > 0 ? "TMDb " + Number(details.vote_average).toFixed(1) + "/10" : ""
      ].filter(Boolean);
      page.innerHTML = '<div class="page-transition title-detail-page">' +
        '<button class="button button-quiet title-back-button" data-action="title-back">← Back to guide</button>' +
        '<section class="title-detail-hero" style="' +
        (backdrop ? 'background-image:linear-gradient(90deg,var(--sf-bg) 5%,color-mix(in srgb,var(--sf-bg) 85%,transparent) 58%,transparent),url(\'' +
          escapeHtml(backdrop) + '\')' : "") + '">' +
        '<div class="title-detail-art">' + (poster
          ? '<img src="' + escapeHtml(poster) + '" alt="" referrerpolicy="no-referrer">'
          : '<div class="tmdb-no-artwork title-no-artwork">No artwork available</div>') + '</div>' +
        '<div class="title-detail-copy"><div class="eyebrow">' +
        (isMovie ? "MOVIE" : "TV SERIES") + ' · TMDb</div><h1>' + escapeHtml(title) + '</h1>' +
        '<div class="title-detail-meta">' + metadata.map((value) =>
          '<span>' + escapeHtml(value) + '</span>').join("") + '</div>' +
        (genres.length ? '<div class="title-detail-genres">' + genres.map((genre) =>
          '<span>' + escapeHtml(genre) + '</span>').join("") + '</div>' : "") +
        (details.overview ? '<p class="title-detail-overview">' +
          escapeHtml(details.overview) + '</p>' : '<p class="title-detail-overview">No description is available.</p>') +
        '<div class="title-detail-actions">' +
        (local ? '<button class="button button-primary" data-play="' + escapeHtml(local.id) +
          '">Play your source</button>' :
          '<button class="button button-primary" data-nav="add">Add an authorized source</button>') +
        '<button class="button button-quiet" data-tmdb-kind="' + selected.kind +
          '" data-tmdb-id="' + selected.id + '" data-tmdb-title="' + escapeHtml(title) +
          '">Where to watch</button></div>' +
        (cast.length ? '<div class="title-detail-cast"><strong>Cast</strong><span>' +
          cast.map(escapeHtml).join(" · ") + '</span></div>' : "") +
        '<p class="provider-attribution">Metadata and provider availability are provided by TMDb. ' +
        'Availability is informational and does not provide playback rights. Play is available only for a matching source in your library.</p>' +
        '</div></section></div>';
    } catch (error) {
      page.innerHTML = '<div class="page-transition"><button class="button button-quiet title-back-button" ' +
        'data-action="title-back">← Back to guide</button><div class="empty-state">' +
        '<strong>Could not load title details</strong>' + escapeHtml(error.message) +
        '<br><button class="button button-primary button-small" data-action="retry-view">Try again</button></div></div>';
    }
  }

  async function renderDiscover(append) {
    if (!state.providers.tmdbEnabled) {
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">METADATA CATALOG</div><h1>Movie & TV guide</h1></div></div>' +
        '<div class="empty-state"><strong>Discovery is turned off</strong><p>Turn on the optional TMDb catalog in Provider settings.</p>' +
        '<button class="button button-primary" data-nav="providers">Provider settings</button></div></div>';
      return;
    }
    if (!state.providers.tmdbToken.trim()) {
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">METADATA CATALOG</div><h1>Movie & TV guide</h1></div></div>' +
        '<div class="empty-state"><strong>Connect TMDb to browse titles</strong><p>TMDb provides metadata and artwork, not playable streams. Add your API read token in settings.</p>' +
        '<button class="button button-primary" data-nav="providers">Configure providers</button></div></div>';
      return;
    }

    try {
      const query = state.discoverQuery.trim();
      const page = state.discoverPage;
      const endpoint = query
        ? "search/multi?query=" + encodeURIComponent(query) + "&include_adult=false&page=" + page
        : "trending/" + (state.discoverType === "all" ? "all" : state.discoverType) +
          "/week?page=" + page;
      const [data, catalog] = await Promise.all([
        tmdbRequest(endpoint),
        api("/api/v1/catalog")
      ]);
      state.catalog = catalog.items || [];
      let results = (data.results || []).filter((item) =>
        item.media_type !== "person" && (item.media_type === "movie" || item.media_type === "tv"));
      if (state.discoverType !== "all") {
        results = results.filter((item) =>
          item.media_type === state.discoverType ||
          (!item.media_type && state.discoverType === "movie" && item.title) ||
          (!item.media_type && state.discoverType === "tv" && item.name));
        results = results.map((item) => Object.assign({}, item, {
          media_type: item.media_type || state.discoverType
        }));
      }
      if (append) state.discoverItems = state.discoverItems.concat(results);
      else state.discoverItems = results;
      const cards = state.discoverItems.map(tmdbCard).join("");
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">METADATA CATALOG</div><h1>Movie & TV guide</h1>' +
        '<div class="muted">Find titles and match them with media sources you are authorized to use.</div></div>' +
        '<button class="button button-quiet" data-nav="providers">Provider settings</button></div>' +
        '<form id="discover-form" class="provider-search-form"><input name="query" type="search" ' +
        'value="' + escapeHtml(state.discoverQuery) + '" placeholder="Search movies and TV" aria-label="Search movies and TV">' +
        '<select id="discover-type" aria-label="Title type"><option value="all" ' +
        (state.discoverType === "all" ? "selected" : "") + '>Movies & TV</option>' +
        '<option value="movie" ' + (state.discoverType === "movie" ? "selected" : "") +
        '>Movies</option><option value="tv" ' + (state.discoverType === "tv" ? "selected" : "") +
        '>TV series</option></select><button class="button button-primary">Search</button></form>' +
        (cards ? '<div class="media-grid">' + cards + '</div>' :
          '<div class="empty-state"><strong>No titles found</strong><p>Try a different search.</p></div>') +
        (data.total_pages > page ? '<div class="provider-more"><button class="button button-quiet" data-action="discover-more">Load more</button></div>' : "") +
        '<p class="provider-attribution">This product uses the TMDB API but is not endorsed or certified by TMDB. ' +
        'Streaming availability is provided through TMDb and <a href="https://www.justwatch.com/" target="_blank" rel="noopener noreferrer">JustWatch</a> and links to the provider; it is not a playable stream.</p></div>';
    } catch (error) {
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">METADATA CATALOG</div><h1>Movie & TV guide</h1></div></div>' +
        '<div class="empty-state"><strong>Could not load TMDb</strong><p>' +
        escapeHtml(error.message) + '</p><button class="button button-primary" data-action="retry-view">Try again</button></div></div>';
    }
  }

  function jamendoTrackCard(track, index) {
    const audio = httpsUrl(track.audio, ["jamendo.com"]);
    if (!audio || !track.license_ccurl) return "";
    const image = httpsUrl(track.album_image, ["jamendo.com"]);
    const trackUrl = httpsUrl(track.shareurl, ["jamendo.com"]);
    const license = text(track.license_ccurl).replace(/^http:/i, "https:");
    const licenseUrl = httpsUrl(license, ["creativecommons.org"]);
    const attribution = "“" + text(track.name) + "” by " + text(track.artist_name);
    return '<article class="media-card music-track-card" style="--stagger:' +
      Math.min(index, 16) + '">' +
      (image ? '<img class="provider-poster" src="' + escapeHtml(image) +
        '" alt="" loading="lazy" referrerpolicy="no-referrer">' : "") +
      '<div class="card-body"><h3 class="card-title">' + escapeHtml(track.name) +
      '</h3><div class="card-meta"><span>' + escapeHtml(track.artist_name) +
      '</span><span>' + formatTime(Number(track.duration) || 0) + '</span></div>' +
      '<audio class="jamendo-audio" controls preload="none" src="' + escapeHtml(audio) +
      '" aria-label="Play ' + escapeHtml(attribution) + '"></audio>' +
      '<p class="license-attribution">' +
      (trackUrl ? '<a href="' + escapeHtml(trackUrl) +
        '" target="_blank" rel="noopener noreferrer">' + escapeHtml(attribution) + '</a>' :
        escapeHtml(attribution)) +
      (licenseUrl ? ' · <a href="' + escapeHtml(licenseUrl) +
        '" target="_blank" rel="noopener noreferrer">License</a>' : "") +
      '</p></div></article>';
  }

  async function renderMusic() {
    const library = await api("/api/v1/catalog?type=music");
    state.catalog = library.items || [];
    const librarySection = state.catalog.length
      ? '<section class="content-section">' +
        sectionHead("Your music", state.catalog.length + " user-added stream") +
        mediaGrid(state.catalog) + '</section>'
      : "";
    if (!state.providers.jamendoEnabled) {
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">OPEN MUSIC CATALOG</div><h1>Music</h1></div></div>' +
        librarySection +
        '<div class="empty-state"><strong>Jamendo is turned off</strong><p>Turn on the optional music catalog in Provider settings.</p>' +
        '<button class="button button-primary" data-nav="providers">Provider settings</button></div></div>';
      return;
    }
    if (!state.providers.jamendoClientId.trim()) {
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">OPEN MUSIC CATALOG</div><h1>Music</h1></div></div>' +
        librarySection +
        '<div class="empty-state"><strong>Connect Jamendo to browse music</strong><p>Set up a Jamendo API client ID in Provider settings.</p>' +
        '<button class="button button-primary" data-nav="providers">Configure providers</button></div></div>';
      return;
    }
    const params = new URLSearchParams({
      client_id: state.providers.jamendoClientId.trim(),
      format: "json",
      limit: "20",
      offset: String(state.musicOffset),
      include: "licenses",
      ccnc: "true",
      groupby: "artist_id",
      order: "popularity_total"
    });
    if (state.musicQuery.trim()) params.set("search", state.musicQuery.trim());
    try {
      const data = await providerRequest("https://api.jamendo.com/v3.0/tracks/?" + params.toString());
      const responseError = data.headers && data.headers.error_message;
      if (responseError) throw new Error(responseError);
      const tracks = (data.results || []).filter((track) =>
        httpsUrl(track.audio, ["jamendo.com"]) && track.license_ccurl);
      state.musicTracks = state.musicOffset
        ? state.musicTracks.concat(tracks) : tracks;
      const cards = state.musicTracks.map(jamendoTrackCard).filter(Boolean).join("");
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">OPEN MUSIC CATALOG</div><h1>Music</h1>' +
        '<div class="muted">Stream tracks with Creative Commons non-commercial licenses.</div></div>' +
        '<button class="button button-quiet" data-nav="providers">Provider settings</button></div>' +
        librarySection +
        '<form id="music-search-form" class="provider-search-form"><input name="query" type="search" value="' +
        escapeHtml(state.musicQuery) + '" placeholder="Search tracks, artists, or tags" aria-label="Search tracks">' +
        '<button class="button button-primary">Search</button></form>' +
        (cards ? '<div class="media-grid">' + cards + '</div>' :
          '<div class="empty-state"><strong>No playable tracks found</strong><p>Try another search or check your Jamendo client ID.</p></div>') +
        (data.results && data.results.length === 20
          ? '<div class="provider-more"><button class="button button-quiet" data-action="music-more">Load more</button></div>' : "") +
        '<p class="provider-attribution">Music and artwork from <a href="https://www.jamendo.com/" target="_blank" rel="noopener noreferrer">Jamendo</a>. Tracks are streamed from their source; ' +
        'attribution and the Creative Commons license are shown for each track. Downloading is not offered.</p></div>';
    } catch (error) {
      $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
        '<div class="eyebrow">OPEN MUSIC CATALOG</div><h1>Music</h1></div></div>' +
        '<div class="empty-state"><strong>Could not load Jamendo</strong><p>' +
        escapeHtml(error.message) + '</p><button class="button button-primary" data-action="retry-view">Try again</button></div></div>';
    }
  }

  function renderProviderSettings() {
    const settings = state.providers;
    $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
      '<div class="eyebrow">OPTIONAL CATALOG CONNECTIONS</div><h1>Provider settings</h1>' +
      '<div class="muted">Keys are stored in this browser only and are sent directly to the selected provider.</div></div></div>' +
      '<form id="provider-settings-form" class="provider-settings">' +
      '<section class="provider-setting-card"><h2>TMDb · movies and television</h2>' +
      '<label class="provider-toggle"><input name="tmdbEnabled" type="checkbox" ' +
      (settings.tmdbEnabled ? "checked" : "") + '> Enable discovery and title metadata</label>' +
      '<label>API read access token<input name="tmdbToken" type="password" autocomplete="off" value="' +
      escapeHtml(settings.tmdbToken) + '" placeholder="Paste your TMDb API read token"></label>' +
      '<label>Availability region<input name="region" maxlength="2" value="' +
      escapeHtml(settings.region) + '" placeholder="US"></label>' +
      '<p class="provider-attribution">TMDb offers metadata, artwork, and provider availability, not video streams. ' +
      'Availability links to JustWatch/provider information. This product uses the TMDB API but is not endorsed or certified by TMDB.</p></section>' +
      '<section class="provider-setting-card"><h2>Jamendo · music</h2>' +
      '<label class="provider-toggle"><input name="jamendoEnabled" type="checkbox" ' +
      (settings.jamendoEnabled ? "checked" : "") + '> Enable Creative Commons music catalog</label>' +
      '<label>API client ID<input name="jamendoClientId" type="password" autocomplete="off" value="' +
      escapeHtml(settings.jamendoClientId) + '" placeholder="Your Jamendo client ID"></label>' +
      '<p class="provider-attribution">Search and stream available tracks with non-commercial Creative Commons licenses. ' +
      'Track attribution and license are displayed; downloads are not offered.</p></section>' +
      '<section class="provider-setting-card"><h2>Supported stream sources</h2>' +
      '<p>StreamFlow accepts direct media URLs and public M3U/JSON catalog feeds that you are authorized to use. ' +
      'Torrent/debrid scraping, DRM or paywall bypass, and protected stream extraction are not supported. ' +
      'A metadata listing or provider availability result does not grant playback access.</p></section>' +
      '<div class="provider-form-actions"><button class="button button-primary">Save provider settings</button>' +
      '<span class="form-status" role="status"></span></div></form></div>';
  }

  async function showTmdbAvailability(kind, id, title) {
    const modal = $("#provider-info-modal");
    const body = $("#provider-info-content");
    body.innerHTML = '<h2 id="provider-info-title">Streaming availability</h2><p class="muted">' +
      escapeHtml(title) + '</p><div class="empty-state">Loading provider availability…</div>';
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    try {
      const region = text(state.providers.region).toUpperCase();
      const data = await cachedTmdbRequest(
        state.tmdbAvailabilityCache,
        kind + ":" + id + ":" + region,
        kind + "/" + encodeURIComponent(id) + "/watch/providers"
      );
      const country = (data.results || {})[region];
      let providers = "";
      if (country) {
        const groups = [
          ["Included with subscription", country.flatrate],
          ["Free", country.free],
          ["Rent", country.rent],
          ["Buy", country.buy]
        ].filter((entry) => Array.isArray(entry[1]) && entry[1].length);
        providers = groups.map((group) => '<section class="availability-group"><h3>' +
          escapeHtml(group[0]) + '</h3><p>' +
          group[1].map((provider) => escapeHtml(provider.provider_name)).join(", ") +
          '</p></section>').join("");
      }
      const external = country && httpsUrl(country.link, ["themoviedb.org", "justwatch.com"]);
      body.innerHTML = '<h2 id="provider-info-title">Streaming availability</h2><p class="muted">' +
        escapeHtml(title) + ' · Region: ' +
        escapeHtml(region) + '</p>' + (providers || '<p>No provider listings were returned for this region.</p>') +
        (external ? '<a class="button button-primary button-small" href="' +
          escapeHtml(external) + '" target="_blank" rel="noopener noreferrer">Open availability details</a>' : "") +
        '<p class="provider-attribution">Availability data provided through TMDb and <a href="https://www.justwatch.com/" target="_blank" rel="noopener noreferrer">JustWatch</a>. ' +
        'These are provider listings, not direct playback URLs. To play in StreamFlow, add a direct source you are authorized to use.</p>';
    } catch (error) {
      body.innerHTML = '<h2 id="provider-info-title">Streaming availability</h2><p>' +
        escapeHtml(title) + '</p><p>' +
        escapeHtml(error.message) + '</p>';
    }
  }

  function closeProviderInfo() {
    const modal = $("#provider-info-modal");
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  function browseType() {
    return ({ movies: "movie", series: "series", live: "live",
      sports: "sports" }[state.route] || "");
  }

  function renderBrowseGrid() {
    const region = $("#catalog-grid-region");
    if (!region) return;
    resetMediaGridPagination();
    $$(".filter-chip").forEach((chip) =>
      chip.classList.toggle("active", chip.dataset.genre === state.genre));
    const type = browseType();
    const query = state.catalogGridSearch.trim().toLocaleLowerCase();
    const items = state.catalog.filter((item) => {
      if (type && item.type !== type) return false;
      if (state.genre &&
          !text(item.genre).toLocaleLowerCase().includes(state.genre.toLocaleLowerCase())) return false;
      if (state.protocol && !(item.sources || []).some((source) =>
        text(source.protocol).toLocaleLowerCase() === state.protocol)) return false;
      if (query && ![
        item.title, item.genre, item.description, item.type, item.seriesId
      ].some((value) => text(value).toLocaleLowerCase().includes(query))) return false;
      return true;
    });
    region.innerHTML = mediaGrid(items);
    const count = $("#catalog-grid-count");
    if (count) {
      const visible = Math.min(MEDIA_GRID_BATCH_SIZE, items.length);
      count.textContent = items.length
        ? "Showing " + visible + " of " + items.length + " matching stream" +
          (items.length === 1 ? "" : "s")
        : "0 matching streams";
    }
  }

  async function renderBrowse() {
    resetMediaGridPagination();
    const data = await api("/api/v1/catalog?sort=" + encodeURIComponent(state.sort));
    state.catalog = data.items || [];
    const routeItems = state.catalog.filter((item) =>
      !browseType() || item.type === browseType());
    const genres = Array.from(new Set(routeItems.map((item) => item.genre).filter(Boolean)));
    const chips = ["", ...genres].map((genre) =>
      '<button class="filter-chip ' + (state.genre === genre ? "active" : "") +
      '" data-genre="' + escapeHtml(genre) + '">' +
      (genre ? escapeHtml(genre) : "All") + '</button>').join("");
    const sortOptions = [
      ["trending", "Trending"], ["rating", "Top rated"], ["latency", "Lowest latency"], ["sources", "Most sources"]
    ].map(([value, label]) => '<option value="' + value + '" ' +
      (state.sort === value ? "selected" : "") + '>' + label + '</option>').join("");
    let epg = "";
    if (state.route === "live") {
      const guide = await api("/api/v1/iptv/epg");
      epg = sectionHead("On the air", "Live channels synced from the catalog") +
        '<div class="sf-surface" style="border:1px solid var(--sf-border);border-radius:15px;overflow:hidden">' +
        (guide.channels || []).map((channel) => {
          const item = routeItems.find((entry) => entry.id === channel.id);
          if (!item) return "";
          return '<div class="epg-row"><div class="epg-info"><strong>' +
            escapeHtml(channel.title) + '</strong><small><span class="live-tag">● LIVE</span> · ' +
            escapeHtml(channel.now) + ' · Next: ' + escapeHtml(channel.next) +
            '</small></div><button class="button button-primary button-small" data-play="' +
            escapeHtml(item.id) + '">Watch</button></div>';
        }).join("") + '</div>';
    }
    $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
      '<div class="eyebrow">YOUR STREAMING LIBRARY</div><h1>' +
      escapeHtml(routeTitle()) + '</h1><div class="muted">' + routeItems.length +
      ' user-added stream' + (routeItems.length === 1 ? '' : 's') + '</div></div>' +
      '<select class="browse-select" id="sort-select" aria-label="Sort catalog">' +
      sortOptions + '</select></div><div class="filter-row">' + chips +
      '<select class="browse-select" id="protocol-select" aria-label="Protocol filter">' +
      '<option value="">All protocols</option><option value="hls" ' +
      (state.protocol === "hls" ? "selected" : "") + '>HLS</option><option value="http" ' +
      (state.protocol === "http" ? "selected" : "") + '>HTTP</option></select></div>' +
      '<div class="catalog-grid-toolbar"><input id="catalog-grid-search" type="search" value="' +
      escapeHtml(state.catalogGridSearch) +
      '" placeholder="Search all cached titles and categories" aria-label="Search all catalog items">' +
      '<span id="catalog-grid-count" class="muted"></span></div>' +
      '<div id="catalog-grid-region"></div>' + epg + '</div>';
    renderBrowseGrid();
  }

  async function renderMyList() {
    const data = await api("/api/v1/mylist");
    state.savedIds = new Set((data.items || []).map((item) => item.id));
    renderNavigation();
    $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
      '<div class="eyebrow">YOUR COLLECTION</div><h1>My List</h1><div class="muted">' +
      data.items.length + ' saved titles · synced by the backend</div></div></div>' +
      mediaGrid(data.items || []) + '</div>';
  }

  async function renderHistory() {
    const data = await api("/api/v1/history");
    state.historyCount = (data.items || []).length;
    const entries = data.items || [];
    $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
      '<div class="eyebrow">WATCH HISTORY STACK</div><h1>History</h1><div class="muted">' +
      entries.length + ' recent playback points · newest first</div></div>' +
      (entries.length ? '<button class="button button-quiet button-small" data-action="clear-history">Clear history</button>' : '') +
      '</div>' + (entries.length ? entries.map((entry, index) => {
        const item = state.catalog.find((media) => media.id === entry.id) || {
          id: entry.id, title: entry.title, year: "", genre: "Stream"
        };
        const percentage = Math.min(100, Math.max(0, Number(entry.progressSeconds || 0) / 600 * 100));
        return '<article class="history-row" data-play="' + escapeHtml(item.id) +
          '" style="--stagger:' + index + '"><div class="history-info"><strong>' + escapeHtml(item.title) +
          '</strong><small>' + escapeHtml(item.year || item.genre || "Stream") + ' · ' +
          Math.floor(Number(entry.progressSeconds || 0) / 60) +
          ' min watched</small><div class="history-progress"><i style="width:' +
          percentage + '%"></i></div></div><span class="muted">▶</span></article>';
      }).join("") : '<div class="empty-state"><strong>Your history is clear</strong>Start watching something and it will appear here when you move to another stream.</div>') +
      '</div>';
  }

  async function renderSources() {
    const [nodeData, telemetry] = await Promise.all([
      api("/api/v1/nodes"),
      api("/api/v1/telemetry")
    ]);
    state.logs = telemetry.logs || state.logs;
    const nodes = nodeData.nodes || [];
    const nodeCards = nodes.map((node, index) =>
      '<article class="node-row" style="--stagger:' + index + '">' +
      '<span class="node-symbol">⌁</span><div class="node-detail"><strong>' +
      escapeHtml(node.name) + '</strong><small>' + escapeHtml(node.protocol) +
      ' · ' + escapeHtml(node.url) + '</small></div><span class="node-state ' +
      (node.online ? "" : "offline") + '"><i></i>' +
      (node.online ? Number(node.latencyMs) + " ms" : "offline") +
      '</span><button class="toggle ' + (node.online ? "on" : "") +
      '" role="switch" aria-checked="' + Boolean(node.online) +
      '" aria-label="Toggle ' + escapeHtml(node.name) + '" data-node-toggle="' +
      escapeHtml(node.id) + '"></button></article>').join("");
    $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
      '<div class="eyebrow">SOURCE CONTROL ROOM</div><h1>Nodes & connectors</h1>' +
      '<div class="muted">' + telemetry.nodesOnline + ' of ' + telemetry.nodesTotal +
      ' online · ping and failover state from the backend</div></div>' +
      '<button class="button button-primary button-small" data-action="ping-nodes">⟳ Ping all nodes</button></div>' +
      '<form id="node-form" class="node-form"><input name="name" required placeholder="Connector name">' +
      '<input name="url" required type="url" placeholder="https://your-stream.example/live.m3u8">' +
      '<select name="protocol"><option>HLS</option><option>HTTP</option></select>' +
      '<button class="button button-primary button-small">Add connector</button></form>' +
      '<div class="node-grid">' + nodeCards + '</div>' +
      sectionHead("Engine console", "Recent telemetry and node events") +
      '<div class="console">' + (state.logs.length
        ? state.logs.map((line) => '<p>› ' + escapeHtml(line) + '</p>').join("")
        : '<p>› Waiting for engine events…</p>') + '</div></div>';
  }

  function renderAddStream() {
    state.providerAdditionalUrls = [];
    const publicSourceRows = QUICK_CATALOG_PRESETS.concat(ADDITIONAL_PUBLIC_SOURCES).map((source) => {
      const feedLinks = [source.url].concat(source.additionalUrls || [])
        .filter(Boolean).map((url, index) =>
          '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">Feed ' +
          (index + 1) + '</a>').join("");
      return '<article class="public-source-row"><div><strong>' +
        escapeHtml(source.label) + '</strong><span>' + escapeHtml(source.format || "M3U · user-provided feed") +
        '</span><small>' + escapeHtml(source.sourceNote || "") + '</small></div>' +
        '<div class="public-source-links"><a href="' + escapeHtml(source.sourcePage || source.url || "#") +
        '" target="_blank" rel="noopener noreferrer">Source</a>' + feedLinks + '</div></article>';
    }).join("");
    $("#page-content").innerHTML = '<div class="page-transition"><div class="page-heading"><div>' +
      '<div class="eyebrow">YOUR LIBRARY</div><h1>Add media</h1>' +
      '<div class="muted">Import a catalog feed, or add a single direct stream.</div></div></div>' +
      '<section class="content-section"><h2>Import provider catalog</h2>' +
      '<p class="form-help">Paste a public HTTPS M3U playlist URL or JSON feed URL. Titles, types, groups, episode details, and available poster URLs are read from the feed. The provider must allow browser CORS. Imports are limited to 5,000 library entries. Parsed feeds are cached in IndexedDB for 12 hours; use Refresh Feed to bypass the cache. Provider web pages and login portals are not supported; cookies and login credentials are not used.</p>' +
      '<form id="provider-form" class="node-form media-form provider-form">' +
      '<label class="form-wide">Provider feed URL<input name="feedUrl" required type="url" placeholder="https://provider.example/catalog.m3u"></label>' +
      '<div class="quick-catalogs form-wide"><strong>Quick-Add Free Public Catalogs</strong>' +
      '<p class="form-help">Preset feeds are third-party channel lists; availability and viewing rights vary by region. Check provider terms and only play streams you are authorized to use.</p>' +
      '<div class="quick-catalog-buttons">' + QUICK_CATALOG_PRESETS.map((preset) =>
        '<button class="button button-quiet button-small" type="button" data-provider-preset="' +
        escapeHtml(preset.id) + '"' + (preset.unavailable
          ? ' disabled title="' + escapeHtml(preset.unavailable) + '"' : "") + '>' +
        escapeHtml(preset.label) + '</button>').join("") + '</div>' +
      (QUICK_CATALOG_PRESETS.find((preset) => preset.id === "plex").unavailable
        ? '<p class="form-help">Plex preset is disabled because its circulated M3U includes an embedded Plex access token; use your own authorized feed instead.</p>'
        : "") + '</div>' +
      '<details class="public-source-directory form-wide" open><summary>Verified public source directory</summary>' +
      '<div class="public-source-list">' + publicSourceRows + '</div>' +
      '<p class="form-help">Also supported: browser-accessible M3U playlists, JSON feeds with title and URL fields, and direct HLS/MP4 media URLs. The list is curated, not exhaustive. Public listing does not guarantee that a stream is authorized, available, or playable in your region.</p></details>' +
      '<p class="form-help form-wide">M3U entries are categorized from their group/title metadata; JSON feeds may return an array or an <code>items</code> array with title and URL fields. This imports a snapshot; re-import to check for new entries. Duplicate media URLs are skipped. The backend does not store the feed URL; the browser keeps it with parsed entries in IndexedDB for 12 hours. Imported media URLs are saved locally, and tokens embedded in URLs are used as supplied.</p>' +
      '<div class="form-actions form-wide"><button class="button button-primary" type="submit">Import catalog</button>' +
      '<button class="button button-quiet" type="button" data-action="refresh-provider-feed">Refresh Feed</button>' +
      '<span class="form-status" role="status" aria-live="polite"></span></div></form></section>' +
      '<section class="content-section"><h2>Add one stream manually</h2>' +
      '<form id="media-form" class="node-form media-form">' +
      '<label>Title<input name="title" required maxlength="160" placeholder="A name for this stream"></label>' +
      '<label>Direct media URL<input name="url" required type="url" placeholder="https://example.org/video.m3u8"></label>' +
      '<p class="form-help">Use a direct browser-playable media URL (for example, an HLS .m3u8 manifest or a supported MP4 file). Watch-page URLs such as YouTube links are not direct media streams.</p>' +
      '<label>Type<select name="type"><option value="movie">Movie</option><option value="series">Series episode</option><option value="live">Live TV</option><option value="sports">Sports</option><option value="music">Music</option></select></label>' +
      '<div class="episode-fields" hidden><label>Series name<input name="seriesId" maxlength="160" placeholder="Optional grouping name"></label>' +
      '<label>Season<input name="season" type="number" min="0" max="999" value="1"></label>' +
      '<label>Episode<input name="episode" type="number" min="0" max="999" value="1"></label></div>' +
      '<label>Genre<input name="genre" maxlength="80" placeholder="Optional"></label>' +
      '<label>Year<input name="year" maxlength="20" placeholder="Optional"></label>' +
      '<label>Resolution<input name="resolution" maxlength="32" placeholder="Optional"></label>' +
      '<label>Poster URL<input name="posterUrl" type="url" placeholder="Optional https:// image URL"></label>' +
      '<label>Description<textarea name="description" rows="3" maxlength="4000" placeholder="Optional"></textarea></label>' +
      '<div class="form-actions"><button class="button button-primary" type="submit">Add to my library</button>' +
      '<span class="form-status" role="status" aria-live="polite"></span></div></form></section></div>';
  }

  function safeRemoteUrl(value, httpsOnly) {
    try {
      const url = new URL(String(value || "").trim());
      if ((httpsOnly && url.protocol !== "https:") ||
          (!httpsOnly && url.protocol !== "https:" && url.protocol !== "http:") ||
          url.username || url.password) return "";
      return url.href;
    } catch (_) {
      return "";
    }
  }

  function feedAttribute(line, name) {
    const match = line.match(new RegExp("(?:^|\\s)" + name + '="([^"]*)"', "i"));
    return match ? match[1].trim() : "";
  }

  function inferredMediaType(typeHint, group, title) {
    const value = (String(typeHint || "") + " " + String(group || "") + " " +
      String(title || "")).toLowerCase();
    if (/sport|football|basketball|tennis/.test(value)) return "sports";
    if (/music|concert|radio/.test(value)) return "music";
    if (/series|episode|tv show|television show|season/.test(value) ||
        /\bS\d{1,2}\s*E\d{1,3}\b/i.test(title) ||
        /\b\d{1,2}x\d{1,3}\b/i.test(title)) return "series";
    if (/movie|movies|film|cinema|vod/.test(value)) return "movie";
    return "live";
  }

  function episodeMetadata(title, type, suppliedSeries) {
    const match = String(title || "").match(
      /^(.*?)\s*(?:[-._ ]+)?S(\d{1,2})\s*E(\d{1,3})\b/i) ||
      String(title || "").match(/^(.*?)\s+(\d{1,2})x(\d{1,3})\b/i);
    if (type !== "series") return { seriesId: "", season: 0, episode: 0 };
    if (!match) {
      return { seriesId: String(suppliedSeries || title || "").slice(0, 160), season: 0, episode: 0 };
    }
    return {
      seriesId: String(suppliedSeries || match[1] || title).trim().slice(0, 160),
      season: Number(match[2]),
      episode: Number(match[3])
    };
  }

  function normalizeFeedItem(entry, defaults) {
    const source = entry && typeof entry === "object" ? entry : {};
    const fallback = defaults || {};
    const title = String(source.title || source.name || source["tvg-name"] ||
      fallback.title || "").trim();
    const url = safeRemoteUrl(source.url || source.stream_url ||
      source.streamUrl || source.directUrl || source.link, false);
    if (!title || !url) return null;

    const group = String(source.genre || source.group || source.groupTitle ||
      source["group-title"] || fallback.group || "").trim().slice(0, 80);
    let type = inferredMediaType(source.type || source.kind ||
      source["tvg-type"] || fallback.type, group, title);
    if (type === "live" &&
        /\.(mp4|m4v|mkv|mov|avi|webm|mpg)$/i.test(new URL(url).pathname)) {
      type = "movie";
    }
    const episode = episodeMetadata(title, type,
      source.seriesId || source.series || source.series_name);
    const posterUrl = safeRemoteUrl(source.posterUrl || source.poster ||
      source.logo || source.cover || source["tvg-logo"], false);
    return {
      title: title.slice(0, 160),
      url: url,
      type: type,
      genre: group,
      year: String(source.year || "").slice(0, 20),
      resolution: String(source.resolution || "").slice(0, 32),
      description: String(source.description || source.plot || "").slice(0, 4000),
      posterUrl: posterUrl,
      seriesId: episode.seriesId,
      season: Number.isInteger(Number(source.season)) && source.season != null
        ? Math.max(0, Math.min(999, Number(source.season))) : episode.season,
      episode: Number.isInteger(Number(source.episode)) && source.episode != null
        ? Math.max(0, Math.min(999, Number(source.episode))) : episode.episode
    };
  }

  async function parseM3U(content, onProgress) {
    const lines = content.split(/\r?\n/);
    const firstLine = lines.find((line) => line.trim());
    if (!firstLine || !firstLine.trim().toUpperCase().startsWith("#EXTM3U")) {
      throw new Error("The URL did not return a standard M3U playlist.");
    }
    const items = [];
    let skipped = 0;
    let metadata = null;
    for (let start = 0; start < lines.length; start += M3U_PARSE_CHUNK_LINES) {
      const end = Math.min(start + M3U_PARSE_CHUNK_LINES, lines.length);
      for (let index = start; index < end; index += 1) {
        const line = lines[index].trim();
        if (!line) continue;
        if (line.toUpperCase().startsWith("#EXTINF:")) {
          let quoted = false;
          let comma = -1;
          for (let i = 0; i < line.length; i += 1) {
            if (line[i] === '"') quoted = !quoted;
            else if (line[i] === "," && !quoted) {
              comma = i;
              break;
            }
          }
          const header = comma >= 0 ? line.slice(0, comma) : line;
          metadata = {
            title: comma >= 0 ? line.slice(comma + 1).trim() : feedAttribute(header, "tvg-name"),
            group: feedAttribute(header, "group-title"),
            type: feedAttribute(header, "tvg-type"),
            logo: feedAttribute(header, "tvg-logo"),
            series: feedAttribute(header, "series")
          };
          continue;
        }
        if (line[0] === "#" || !metadata) continue;
        const item = normalizeFeedItem({
          title: metadata.title,
          url: line,
          type: metadata.type,
          genre: metadata.group,
          "tvg-logo": metadata.logo,
          series: metadata.series
        }, metadata);
        if (item) {
          items.push(item);
          if (items.length > MAX_IMPORT_ENTRIES) {
            throw new Error("This feed exceeds the 5,000 library entry limit.");
          }
        } else {
          skipped += 1;
        }
        metadata = null;
      }
      if (end < lines.length) {
        if (onProgress) onProgress(end, lines.length);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
    }
    return { items: items, skipped: skipped };
  }

  function parseJsonFeed(content) {
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch (_) {
      throw new Error("The provider response is neither an M3U playlist nor valid JSON.");
    }
    const records = Array.isArray(parsed) ? parsed :
      (parsed && (Array.isArray(parsed.items) ? parsed.items :
        (Array.isArray(parsed.streams) ? parsed.streams : null)));
    if (!records) {
      throw new Error("JSON feeds must be an array or contain an items or streams array.");
    }
    let skipped = 0;
    const items = records.map((entry) => normalizeFeedItem(entry, null))
      .filter((entry) => {
        if (entry) return true;
        skipped += 1;
        return false;
      });
    if (items.length > MAX_IMPORT_ENTRIES) {
      throw new Error("This feed exceeds the 5,000 library entry limit.");
    }
    return { items: items, skipped: skipped };
  }

  function normalizeProviderFeedUrl(rawUrl) {
    const url = safeRemoteUrl(rawUrl, true);
    if (!url) throw new Error("Enter a public HTTPS feed URL without embedded credentials.");
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (host === "localhost" || host.indexOf(".") < 0 ||
        /\.(localhost|local|internal|lan|home)$/.test(host) ||
        host.indexOf(":") >= 0 || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      throw new Error("Use a public HTTPS hostname for the provider feed.");
    }
    return url;
  }

  function openProviderFeedDatabase() {
    if (!window.indexedDB) {
      return Promise.reject(new Error("This browser does not support IndexedDB feed caching."));
    }
    if (!state.feedCacheDbPromise) {
      const requestPromise = new Promise((resolve, reject) => {
        const request = window.indexedDB.open(FEED_CACHE_DATABASE, 1);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains(FEED_CACHE_STORE)) {
            database.createObjectStore(FEED_CACHE_STORE, { keyPath: "url" });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error(
          "Could not open the local IndexedDB feed cache: " +
          (request.error ? request.error.message : "unknown database error")
        ));
        request.onblocked = () => reject(new Error(
          "The local feed cache is blocked by another open StreamFlow tab. Close other tabs and retry."
        ));
      });
      state.feedCacheDbPromise = requestPromise.catch((error) => {
        state.feedCacheDbPromise = null;
        throw error;
      });
    }
    return state.feedCacheDbPromise;
  }

  async function getCachedProviderFeed(url) {
    const database = await openProviderFeedDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(FEED_CACHE_STORE, "readwrite");
      const store = transaction.objectStore(FEED_CACHE_STORE);
      let cached = null;
      const request = store.get(url);
      request.onsuccess = () => {
        const record = request.result;
        if (record && Array.isArray(record.items) &&
            Number(record.expiresAt) > Date.now()) {
          cached = record;
        } else if (record) {
          store.delete(url);
        }
      };
      transaction.oncomplete = () => resolve(cached);
      transaction.onerror = () => reject(new Error(
        "Could not read the IndexedDB feed cache: " +
        (transaction.error ? transaction.error.message : "unknown database error")
      ));
      transaction.onabort = () => reject(new Error(
        "The IndexedDB feed cache read was interrupted."
      ));
    });
  }

  async function cacheProviderFeed(url, parsed) {
    const database = await openProviderFeedDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(FEED_CACHE_STORE, "readwrite");
      transaction.objectStore(FEED_CACHE_STORE).put({
        url: url,
        items: parsed.items,
        skipped: parsed.skipped,
        cachedAt: Date.now(),
        expiresAt: Date.now() + FEED_CACHE_TTL_MS
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error(
        "Could not save this feed to IndexedDB: " +
        (transaction.error ? transaction.error.message : "storage may be full")
      ));
      transaction.onabort = () => reject(new Error(
        "Saving this feed to IndexedDB was interrupted."
      ));
    });
  }

  async function loadParsedProviderFeed(rawUrl, forceRefresh, onProgress) {
    const url = normalizeProviderFeedUrl(rawUrl);
    if (!forceRefresh) {
      const cached = await getCachedProviderFeed(url);
      if (cached) {
        return {
          items: cached.items,
          skipped: Number(cached.skipped) || 0,
          cacheHit: true
        };
      }
    }
    const content = await fetchProviderFeed(url);
    const cleanContent = content.replace(/^\uFEFF/, "").trim();
    const parsed = cleanContent.toUpperCase().startsWith("#EXTM3U")
      ? await parseM3U(cleanContent, onProgress)
      : parseJsonFeed(cleanContent);
    await cacheProviderFeed(url, parsed);
    return { items: parsed.items, skipped: parsed.skipped, cacheHit: false };
  }

  async function fetchProviderFeed(rawUrl) {
    const url = normalizeProviderFeedUrl(rawUrl);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {
        mode: "cors",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        signal: controller.signal
      });
      if (!response.ok) throw new Error("Provider feed returned HTTP " + response.status + ".");
      const declaredLength = Number(response.headers.get("content-length") || 0);
      if (declaredLength > 5 * 1024 * 1024) {
        throw new Error("Provider feed is larger than the 5 MB import limit.");
      }
      if (!response.body || !response.body.getReader) {
        throw new Error("This browser cannot safely read the provider feed.");
      }
      const reader = response.body.getReader();
      const chunks = [];
      let totalBytes = 0;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        totalBytes += chunk.value.byteLength;
        if (totalBytes > 5 * 1024 * 1024) {
          await reader.cancel();
          throw new Error("Provider feed is larger than the 5 MB import limit.");
        }
        chunks.push(chunk.value);
      }
      return await new Blob(chunks).text();
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function submitProviderFeed(form, additionalUrls, forceRefresh) {
    const fields = new FormData(form);
    const status = $(".form-status", form);
    const submit = $('button[type="submit"]', form);
    const refresh = $('[data-action="refresh-provider-feed"]', form);
    submit.disabled = true;
    if (refresh) refresh.disabled = true;
    const feedUrls = [fields.get("feedUrl")].concat(additionalUrls || []).filter(Boolean);
    const result = { items: [], skipped: 0, cachedFeeds: 0, refreshedFeeds: 0 };
    try {
      for (let feedIndex = 0; feedIndex < feedUrls.length; feedIndex += 1) {
        status.textContent = (forceRefresh ? "Refreshing" : "Checking local cache for") +
          " catalog " + (feedIndex + 1) + " of " + feedUrls.length + "…";
        const parsed = await loadParsedProviderFeed(feedUrls[feedIndex],
          Boolean(forceRefresh), (line, total) => {
            status.textContent = "Parsing catalog " + (feedIndex + 1) + " of " +
              feedUrls.length + "… " + line.toLocaleString() + " / " +
              total.toLocaleString() + " lines";
          });
        if (parsed.cacheHit) {
          result.cachedFeeds += 1;
          status.textContent = "Using cached catalog " + (feedIndex + 1) +
            " of " + feedUrls.length + "…";
        } else {
          result.refreshedFeeds += 1;
          status.textContent = "Feed " + (feedIndex + 1) + " of " +
            feedUrls.length + " parsed and cached for 12 hours…";
        }
        if (parsed.items.length > MAX_IMPORT_ENTRIES - result.items.length) {
          throw new Error("Imports are limited to 5,000 library entries.");
        }
        result.items.push.apply(result.items, parsed.items);
        result.skipped += parsed.skipped;
      }
      if (!result.items.length) {
        throw new Error("No usable direct media URLs were found in this feed.");
      }
      status.textContent = "Importing " + result.items.length + " entries…";
      const imported = await api("/api/v1/catalog/import", {
        method: "POST",
        body: { items: result.items }
      });
      state.route = "home";
      await renderPage();
      if (imported.imported === 0) {
        showToast("No new entries; " + imported.duplicates +
          " were already in your library" +
          (forceRefresh ? ". Feed cache refreshed." : "."));
      } else {
        showToast("Imported " + imported.imported + " media entries" +
          (imported.duplicates ? "; skipped " + imported.duplicates + " duplicates" : "") +
          (result.skipped ? "; skipped " + result.skipped + " unsupported entries" : "") +
          (forceRefresh ? "; feed cache refreshed." : "."));
      }
    } catch (error) {
      status.textContent = error.name === "AbortError"
        ? "Provider feed request timed out after 15 seconds."
        : error.name === "TypeError"
          ? "Your browser could not read this feed. It may lack an Access-Control-Allow-Origin (CORS) header, or be blocked by network/redirect policy. Use a CORS-enabled feed or ask the provider to allow browser access."
        : error.message;
      submit.disabled = false;
      if (refresh) refresh.disabled = false;
    }
  }

  async function renderPage() {
    resetMediaGridPagination();
    renderNavigation();
    const page = $("#page-content");
    page.innerHTML = '<div class="skeleton-grid"><span class="skeleton skeleton-hero"></span><span class="skeleton"></span><span class="skeleton"></span></div>';
    try {
      if (state.route === "home") return await renderHome();
      if (state.route === "movies" || state.route === "series" ||
          state.route === "live" || state.route === "sports") return await renderBrowse();
      if (state.route === "discover") return await renderDiscover(false);
      if (state.route === "title") return await renderTitleDetails();
      if (state.route === "music") return await renderMusic();
      if (state.route === "providers") return renderProviderSettings();
      if (state.route === "add") return renderAddStream();
      if (state.route === "mylist") return await renderMyList();
      if (state.route === "history") return await renderHistory();
      if (state.route === "sources") return await renderSources();
    } catch (error) {
      page.innerHTML = '<div class="empty-state"><strong>Could not load this view</strong>' +
        escapeHtml(error.message) + '<br><button class="button button-primary button-small" data-action="retry-view">Try again</button></div>';
    }
  }

  function setRoute(route) {
    if (!["home", "movies", "series", "live", "sports", "music", "add",
      "discover", "providers", "sources", "mylist", "history"].includes(route)) {
      return;
    }
    state.route = route;
    state.genre = "";
    state.protocol = "";
    const sidebar = $("#sidebar");
    sidebar.classList.remove("mobile-open");
    $("#mobile-backdrop").classList.remove("open");
    renderPage();
  }

  function formatTime(seconds) {
    const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const minutes = Math.floor(value / 60);
    const remainder = Math.floor(value % 60);
    return minutes + ":" + String(remainder).padStart(2, "0");
  }

  function showPlayerBanner(message, withVlc) {
    const banner = $("#player-banner");
    if (!banner) return;
    banner.innerHTML = '<span>' + escapeHtml(message) + '</span>' +
      (withVlc ? '<button data-action="open-vlc">Open in VLC</button>' : "");
    banner.classList.add("show");
  }

  function renderSourceRail() {
    const rail = $("#source-list");
    if (!rail) return;
    rail.innerHTML = state.playerSources.map((source) => {
      const selected = source.id === state.selectedSourceId;
      const promoted = source.id === state.promotedId;
      return '<div class="source-row ' + (selected ? "selected " : "") +
        (!source.online ? "offline " : "") + (promoted ? "promoted" : "") +
        '"><span class="source-dot"></span><button data-source-select="' +
        escapeHtml(source.id) + '" ' + (!source.online ? "disabled" : "") +
        '><span class="source-name">' + escapeHtml(source.name) +
        '</span><span class="source-meta">' + escapeHtml(source.protocol) +
        ' · ' + (source.online ? "online" : "offline") + '</span></button><span class="source-latency">' +
        Number(source.latencyMs || 0) + ' ms</span></div>';
    }).join("") || '<div class="subtle" style="padding:10px">No mirrors returned.</div>';
  }

  function renderPlayer() {
    const item = state.playerMedia;
    if (!item) return;
    const episodeIndex = state.seriesEpisodes.findIndex((episode) => episode.id === item.id);
    const isSeries = state.seriesEpisodes.length > 0;
    $("#player-card").innerHTML = '<div class="player-head"><div><h2>' +
      escapeHtml(item.title) + '</h2><small>' + escapeHtml(item.genre) + ' · ' +
      escapeHtml(item.year) + ' · ' + escapeHtml(item.resolution || "HD") +
      '</small></div><button class="player-close" data-action="close-player" aria-label="Close player">×</button></div>' +
      '<div class="player-layout"><div><div class="video-stage"><video id="stream-video" playsinline preload="auto"></video>' +
      '<div id="buffer-overlay" class="buffer-overlay"><span class="spinner"></span></div>' +
      '<div id="player-banner" class="player-banner"><span></span></div></div>' +
      '<div class="player-controls"><input id="seekbar" class="seekbar" type="range" min="0" max="1000" value="0" aria-label="Seek video">' +
      '<div class="control-row"><button data-action="toggle-play" aria-label="Play or pause">▶</button>' +
      '<button data-action="toggle-mute" aria-label="Mute or unmute">◖</button>' +
      '<input id="volume-control" type="range" min="0" max="1" step=".05" value=".8" aria-label="Volume">' +
      '<span id="time-readout" class="time-readout">0:00 / 0:00</span><span class="control-spacer"></span>' +
      '<button data-action="toggle-cc" aria-label="Toggle captions">CC</button>' +
      '<button data-action="fullscreen" aria-label="Fullscreen">⛶</button></div>' +
      '<div class="telemetry-pills"><span class="telemetry-pill">Buffer <strong id="buffer-value">0%</strong></span>' +
      '<span class="telemetry-pill">Dropped <strong id="dropped-value">0</strong></span>' +
      '<span class="telemetry-pill">Quality <strong id="quality-value">' +
      escapeHtml(item.resolution || "Auto") + '</strong></span>' +
      '<span class="telemetry-pill">Mirror RTT <strong id="source-rtt">— ms</strong></span></div>' +
      '<div class="player-actions">' +
      '<button data-action="prev-episode" ' + (!isSeries || episodeIndex <= 0 ? "disabled" : "") + '>← Prev Ep</button>' +
      '<button data-action="next-episode" ' + (!isSeries || episodeIndex >= state.seriesEpisodes.length - 1 ? "disabled" : "") + '>Next Ep →</button>' +
      '<button data-action="history-back" ' + (!state.historyCount ? "disabled" : "") + '>↶ Back to Previous</button>' +
      '<button data-action="simulate-failover">Simulate Node Drop (Auto-Failover)</button>' +
      '<button data-action="open-vlc">Open in VLC</button></div></div>' +
      '<aside class="source-rail"><div class="source-rail-head"><span>Multi-source rail</span><small>MIN-HEAP</small></div>' +
      '<div id="source-list" class="source-list"></div>' +
      '<form id="mount-form" class="mount-form"><label>Mount Custom Stream URL</label>' +
      '<input name="url" type="url" required placeholder="https://example.net/live.m3u8">' +
      '<button class="button button-primary button-small">Mount and play</button></form></aside></div>';

    $("#player-modal").classList.add("open");
    $("#player-modal").setAttribute("aria-hidden", "false");
    attachVideoEvents();
    renderSourceRail();
  }

  function closeOnBackdrop(event) {
    if (event.target === $("#player-modal")) closePlayer();
  }

  async function openPlayer(item, rememberPrevious) {
    if (!item || !item.id) return;
    const previous = state.playerMedia || state.lastPlayed;
    if (rememberPrevious !== false && previous && previous.id !== item.id) {
      api("/api/v1/history/push", {
        method: "POST",
        body: { id: previous.id, progressSeconds: state.playerMedia ? currentVideoTime() : state.lastProgress }
      }).then((result) => {
        state.historyCount = result.count;
        const back = $('[data-action="history-back"]');
        if (back) back.disabled = false;
      }).catch((error) => showToast(error.message, "error"));
    }
    releasePlayerResources();
    state.playerMedia = item;
    state.playerTime = 0;
    state.failoverCount = 0;
    state.promotedId = "";
    state.seriesEpisodes = [];
    state.selectedSourceId = "";
    if (item.type === "series" && item.seriesId) {
      try {
        const data = await api("/api/v1/playback/series/" + encodeURIComponent(item.id));
        state.seriesEpisodes = data.episodes || [];
        const index = state.seriesEpisodes.findIndex((episode) => episode.id === item.id);
        for (let i = 0; i < index; i++) {
          await api("/api/v1/playback/step", { method: "POST", body: { direction: "next" } });
        }
      } catch (error) {
        showToast("Episode navigation is unavailable: " + error.message, "error");
      }
    }
    try {
      const [sourceData, history] = await Promise.all([
        api("/api/v1/stream/" + encodeURIComponent(item.id) + "/sources"),
        api("/api/v1/history")
      ]);
      state.playerSources = sourceData.sources || [];
      state.historyCount = (history.items || []).length;
    } catch (error) {
      state.playerSources = item.sources || [];
      showToast("Using catalog mirrors: " + error.message, "error");
    }
    state.selectedSourceId = (state.playerSources.find((source) => source.online) || {}).id || "";
    renderPlayer();
    const source = state.playerSources.find((entry) => entry.id === state.selectedSourceId);
    if (source) mountPlayerSource(source, 0);
    else showPlayerBanner("No online source is available. You can try Open in VLC.", true);
  }

  function currentVideoTime() {
    const video = $("#stream-video");
    return video && Number.isFinite(video.currentTime) ? video.currentTime : state.playerTime;
  }

  function clearStartupTimer() {
    if (state.startupTimer) clearTimeout(state.startupTimer);
    state.startupTimer = null;
  }

  function attachVideoEvents() {
    const video = $("#stream-video");
    video.addEventListener("play", () => {
      const button = $('[data-action="toggle-play"]');
      if (button) button.textContent = "Ⅱ";
    });
    video.addEventListener("pause", () => {
      const button = $('[data-action="toggle-play"]');
      if (button) button.textContent = "▶";
    });
    video.addEventListener("canplay", () => {
      clearStartupTimer();
      $("#buffer-overlay").classList.remove("show");
      $("#player-banner").classList.remove("show");
      const rtt = state.playerSources.find((source) => source.id === state.selectedSourceId);
      $("#source-rtt").textContent = (rtt ? rtt.latencyMs : "—") + " ms";
    });
    video.addEventListener("playing", () => {
      clearStartupTimer();
      $("#buffer-overlay").classList.remove("show");
      $("#player-banner").classList.remove("show");
    });
    video.addEventListener("waiting", () => {
      if (!video.paused) $("#buffer-overlay").classList.add("show");
    });
    video.addEventListener("timeupdate", updatePlayerTime);
    video.addEventListener("progress", updateBufferPill);
    video.addEventListener("durationchange", updatePlayerTime);
  }

  function updatePlayerTime() {
    const video = $("#stream-video");
    if (!video) return;
    state.playerTime = video.currentTime || 0;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const seek = $("#seekbar");
    if (seek && duration > 0) seek.value = String(Math.round(video.currentTime / duration * 1000));
    const readout = $("#time-readout");
    if (readout) readout.textContent = formatTime(video.currentTime) + " / " + formatTime(duration);
    if (state.playerMedia) state.lastPlayed = state.playerMedia;
    state.lastProgress = state.playerTime;
  }

  function updateBufferPill() {
    const video = $("#stream-video");
    const value = $("#buffer-value");
    if (!video || !value || !video.duration || !video.buffered.length) return;
    const bufferedEnd = video.buffered.end(video.buffered.length - 1);
    value.textContent = Math.min(100, Math.round(bufferedEnd / video.duration * 100)) + "%";
  }

  function mountPlayerSource(source, resumeAt) {
    const video = $("#stream-video");
    if (!video) return;
    clearStartupTimer();
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
    state.selectedSourceId = source.id;
    if (state.videoErrorHandler) {
      video.removeEventListener("error", state.videoErrorHandler);
    }
    state.videoErrorHandler = () => {
      if (state.selectedSourceId !== source.id) return;
      $("#buffer-overlay").classList.remove("show");
      triggerFailover("The selected source returned a playback error.");
    };
    video.addEventListener("error", state.videoErrorHandler);
    renderSourceRail();
    $("#quality-value").textContent = (state.playerMedia.resolution || "Auto") +
      (source.protocol ? " · " + source.protocol : "");
    $("#buffer-overlay").classList.add("show");
    $("#player-banner").classList.remove("show");
    video.pause();
    video.removeAttribute("src");
    video.load();
    const url = source.url;
    const isHls = /\.m3u8(?:[?#]|$)/i.test(url) || String(source.protocol).toLowerCase() === "hls";
    const restoreAndPlay = () => {
      if (resumeAt > 0 && Number.isFinite(video.duration)) {
        try { video.currentTime = Math.min(resumeAt, Math.max(0, video.duration - 1)); } catch (_) {}
      }
      video.play().catch(() => {
        $("#buffer-overlay").classList.remove("show");
        showToast("Press play to start this stream.", "info");
      });
    };
    video.addEventListener("loadedmetadata", restoreAndPlay, { once: true });

    if (isHls && window.Hls && window.Hls.isSupported()) {
      state.hls = new window.Hls({ enableWorker: true, lowLatencyMode: true });
      state.hls.on(window.Hls.Events.ERROR, function (_event, data) {
        if (state.selectedSourceId === source.id && data && data.fatal) {
          triggerFailover("HLS reported a fatal " + (data.type || "stream") + " error.");
        }
      });
      state.hls.loadSource(url);
      state.hls.attachMedia(video);
    } else if (isHls && video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
      video.load();
    } else if (isHls) {
      $("#buffer-overlay").classList.remove("show");
      showPlayerBanner("This browser cannot play HLS directly. Try another mirror or open this stream in VLC.", true);
      return;
    } else {
      video.src = url;
      video.load();
    }

    state.startupTimer = window.setTimeout(() => {
      if (video.readyState < 2) {
        triggerFailover("This source did not become playable within 5 seconds.");
      }
    }, 5000);
    if (state.bufferTimer) clearInterval(state.bufferTimer);
    state.bufferTimer = window.setInterval(() => {
      if (video && !video.paused) {
        api("/api/v1/buffer/tick", { method: "POST", body: { bytes: 65536 } })
          .catch(() => {});
      }
    }, 2500);
  }

  async function refreshSourceRail() {
    if (!state.playerMedia) return;
    try {
      const data = await api("/api/v1/stream/" + encodeURIComponent(state.playerMedia.id) + "/sources");
      state.playerSources = data.sources || [];
      renderSourceRail();
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function triggerFailover(reason) {
    if (!state.playerMedia || state.failoverBusy) return;
    if (state.failoverCount >= Math.max(1, state.playerSources.length)) {
      showPlayerBanner("All available mirrors have failed. Try opening the stream in VLC.", true);
      return;
    }
    state.failoverBusy = true;
    state.failoverCount += 1;
    const resumeAt = currentVideoTime();
    showPlayerBanner(reason + " Switching to the next ranked mirror…", false);
    try {
      const result = await api("/api/v1/stream/" +
        encodeURIComponent(state.playerMedia.id) + "/failover", { method: "POST", body: {} });
      state.playerSources = result.sources || [];
      if (result.exhausted || !result.source) {
        state.failoverBusy = false;
        renderSourceRail();
        showPlayerBanner("No online mirrors remain. Open the selected URL in VLC or mount another source.", true);
        return;
      }
      state.promotedId = result.source.id;
      state.failoverBusy = false;
      renderSourceRail();
      mountPlayerSource(result.source, resumeAt);
      showToast("Failed node removed; " + result.source.name + " promoted from the min-heap.");
    } catch (error) {
      state.failoverBusy = false;
      showPlayerBanner("Automatic failover could not complete: " + error.message, true);
    }
  }

  function releasePlayerResources() {
    clearStartupTimer();
    if (state.bufferTimer) clearInterval(state.bufferTimer);
    state.bufferTimer = null;
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
    const video = $("#stream-video");
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  }

  async function switchEpisode(direction) {
    if (!state.playerMedia) return;
    const old = state.playerMedia;
    try {
      await api("/api/v1/history/push", {
        method: "POST",
        body: { id: old.id, progressSeconds: currentVideoTime() }
      });
      state.historyCount += 1;
      const result = await api("/api/v1/playback/step", {
        method: "POST", body: { direction: direction }
      });
      const item = result.media;
      if (!item) throw new Error("The server did not return the selected episode.");
      state.playerMedia = item;
      state.lastPlayed = item;
      state.playerTime = 0;
      const sources = await api("/api/v1/stream/" + encodeURIComponent(item.id) + "/sources");
      state.playerSources = sources.sources || [];
      state.selectedSourceId = (state.playerSources.find((source) => source.online) || {}).id || "";
      renderPlayer();
      const source = state.playerSources.find((entry) => entry.id === state.selectedSourceId);
      if (source) mountPlayerSource(source, 0);
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function goBackInHistory() {
    try {
      const entry = await api("/api/v1/history/pop", { method: "POST", body: {} });
      state.historyCount = Math.max(0, state.historyCount - 1);
      const media = await api("/api/v1/media/" + encodeURIComponent(entry.id));
      await openPlayer(media, false);
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  function closePlayer() {
    const video = $("#stream-video");
    if (video) {
      state.lastPlayed = state.playerMedia;
      state.lastProgress = currentVideoTime();
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    clearStartupTimer();
    if (state.bufferTimer) clearInterval(state.bufferTimer);
    state.bufferTimer = null;
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
    $("#player-modal").classList.remove("open");
    $("#player-modal").setAttribute("aria-hidden", "true");
    state.playerMedia = null;
  }

  async function openExternalPlayer() {
    const source = state.playerSources.find((entry) => entry.id === state.selectedSourceId);
    if (!source) return showPlayerBanner("Select a stream source before opening an external player.", false);
    try {
      await api("/api/v1/player/open-external", {
        method: "POST", body: { url: source.url }
      });
      showToast("Stream opened in an external player.");
    } catch (error) {
      showPlayerBanner(error.message, true);
      showToast(error.message, "error");
    }
  }

  async function toggleSaved(id) {
    try {
      const result = await api("/api/v1/mylist/toggle", {
        method: "POST", body: { id: id }
      });
      if (result.saved) state.savedIds.add(id);
      else state.savedIds.delete(id);
      if (state.route === "mylist") await renderMyList();
      else if (state.route === "home") await renderHome();
      else await renderBrowse();
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function toggleNode(id) {
    const node = await api("/api/v1/nodes").then((data) =>
      (data.nodes || []).find((item) => item.id === id));
    if (!node) return showToast("Node not found.", "error");
    try {
      await api("/api/v1/nodes/" + encodeURIComponent(id), {
        method: "PATCH", body: { online: !node.online }
      });
      await renderSources();
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function pingNodes() {
    const button = $("#sync-button");
    button.classList.add("syncing");
    try {
      await api("/api/v1/nodes/ping", { method: "POST", body: {} });
      await updateTelemetry();
      if (state.route === "sources") await renderSources();
      showToast("Node sweep completed.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      button.classList.remove("syncing");
    }
  }

  async function updateTelemetry() {
    try {
      const stats = await api("/api/v1/telemetry");
      state.telemetry = stats;
      state.logs = stats.logs || state.logs;
      $("#ping-badge").textContent = Math.round(stats.avgRttMs || 0) + " ms";
      $("#source-stat").textContent = stats.nodesOnline + "/" + stats.nodesTotal + " live";
      $("#thread-stat").textContent = stats.threadsPool + " pool";
      const spark = $("#sidebar-sparkline");
      const base = Math.max(8, Math.min(23, Number(stats.throughputMbps || 0) * 2));
      spark.innerHTML = Array.from({ length: 10 }, (_, index) => {
        const height = Math.max(5, Math.min(22, base * (0.35 + ((Date.now() / 550 + index * 7) % 12) / 18)));
        return '<i style="height:' + height.toFixed(0) + 'px"></i>';
      }).join("");
    } catch (_) {
      $("#ping-badge").textContent = "offline";
    }
  }

  async function search(query) {
    const box = $("#search-results");
    if (["movies", "series", "live", "sports"].includes(state.route)) {
      state.catalogGridSearch = query.trim();
      const gridSearch = $("#catalog-grid-search");
      if (gridSearch) gridSearch.value = state.catalogGridSearch;
      renderBrowseGrid();
    }
    if (!query.trim()) {
      box.hidden = true;
      return;
    }
    try {
      const data = await api("/api/v1/search?q=" + encodeURIComponent(query.trim()));
      const items = data.items || [];
      box.innerHTML = items.length ? items.slice(0, 8).map((item) =>
        '<button class="search-result" data-play="' + escapeHtml(item.id) + '">' +
        '<span><strong>' +
        escapeHtml(item.title) + '</strong><small>' + escapeHtml(item.genre) +
        ' · ' + escapeHtml(item.type) + '</small></span></button>').join("") :
        '<div class="search-result subtle">No titles match that prefix.</div>';
      box.hidden = false;
    } catch (error) {
      box.innerHTML = '<div class="search-result subtle">' + escapeHtml(error.message) + '</div>';
      box.hidden = false;
    }
  }

  async function playById(id, rememberPrevious) {
    try {
      const item = await api("/api/v1/media/" + encodeURIComponent(id));
      $("#search-results").hidden = true;
      $("#search-input").blur();
      await openPlayer(item, rememberPrevious);
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function submitMount(form) {
    const url = new FormData(form).get("url");
    try {
      const result = await api("/api/v1/stream/" +
        encodeURIComponent(state.playerMedia.id) + "/mount", {
          method: "POST", body: { url: String(url), name: "Custom mounted source" }
        });
      state.playerSources = result.sources || [];
      renderSourceRail();
      const mounted = result.source;
      state.promotedId = mounted.id;
      mountPlayerSource(mounted, 0);
      form.reset();
      showToast("Custom stream mounted and added to the min-heap.");
    } catch (error) {
      showPlayerBanner(error.message, false);
    }
  }

  async function submitMedia(form) {
    const fields = new FormData(form);
    const type = String(fields.get("type") || "movie");
    const body = {
      title: fields.get("title"),
      url: fields.get("url"),
      type: type,
      genre: fields.get("genre"),
      year: fields.get("year"),
      resolution: fields.get("resolution"),
      posterUrl: fields.get("posterUrl"),
      description: fields.get("description")
    };
    if (type === "series") {
      body.seriesId = fields.get("seriesId");
      body.season = Number(fields.get("season") || 0);
      body.episode = Number(fields.get("episode") || 0);
    }
    const status = $(".form-status", form);
    const submit = $('button[type="submit"]', form);
    submit.disabled = true;
    status.textContent = "Adding…";
    try {
      await api("/api/v1/catalog", { method: "POST", body: body });
      state.route = "home";
      await renderPage();
      showToast("Stream added to your library.");
    } catch (error) {
      status.textContent = error.message;
      submit.disabled = false;
    }
  }

  document.addEventListener("click", async (event) => {
    const target = event.target.closest("button, a, article, .history-row");
    if (!target) return;

    if (target.dataset.nav) {
      event.preventDefault();
      return setRoute(target.dataset.nav);
    }
    if (target.dataset.providerPreset) {
      const preset = QUICK_CATALOG_PRESETS.find((item) =>
        item.id === target.dataset.providerPreset);
      if (!preset || preset.unavailable) return;
      const form = $("#provider-form");
      $('input[name="feedUrl"]', form).value = preset.url;
      state.providerAdditionalUrls = preset.additionalUrls || [];
      return submitProviderFeed(form, state.providerAdditionalUrls);
    }
    if (target.dataset.titleDetailKind && target.dataset.titleDetailId) {
      return openTitleDetails(
        target.dataset.titleDetailKind,
        target.dataset.titleDetailId,
        target.dataset.titleDetailTitle || "Selected title"
      );
    }
    if (target.dataset.heroDot != null) {
      return updateHero(Number(target.dataset.heroDot));
    }
    if (target.dataset.play) {
      return playById(target.dataset.play, true);
    }
    if (target.dataset.tmdbId && target.dataset.tmdbKind) {
      return showTmdbAvailability(
        target.dataset.tmdbKind, target.dataset.tmdbId, target.dataset.tmdbTitle || "Selected title");
    }
    if (target.dataset.save) {
      event.stopPropagation();
      return toggleSaved(target.dataset.save);
    }
    if (target.dataset.genre != null) {
      state.genre = target.dataset.genre;
      return renderBrowseGrid();
    }
    if (target.dataset.sourceSelect) {
      const source = state.playerSources.find((item) => item.id === target.dataset.sourceSelect);
      if (source && source.online) mountPlayerSource(source, currentVideoTime());
      return;
    }
    if (target.dataset.nodeToggle) return toggleNode(target.dataset.nodeToggle);

    const action = target.dataset.action;
    if (!action) return;
    if (action === "close-player") return closePlayer();
    if (action === "close-provider-info") return closeProviderInfo();
    if (action === "title-back") return closeTitleDetails();
    if (action === "refresh-provider-feed") {
      return submitProviderFeed(
        $("#provider-form"), state.providerAdditionalUrls, true);
    }
    if (action === "toggle-play") {
      const video = $("#stream-video");
      if (video.paused) video.play().catch(() => showToast("Playback could not start.", "error"));
      else video.pause();
    } else if (action === "toggle-mute") {
      const video = $("#stream-video");
      video.muted = !video.muted;
      target.textContent = video.muted ? "◌" : "◖";
    } else if (action === "fullscreen") {
      const video = $("#stream-video");
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else video.requestFullscreen().catch(() => {});
    } else if (action === "toggle-cc") {
      const video = $("#stream-video");
      let showing = false;
      for (let i = 0; i < video.textTracks.length; ++i) {
        const track = video.textTracks[i];
        track.mode = track.mode === "showing" ? "hidden" : "showing";
        showing = track.mode === "showing";
      }
      target.classList.toggle("active", showing);
      if (!video.textTracks.length) showToast("No caption track is available for this source.");
    } else if (action === "simulate-failover") {
      await triggerFailover("Manual node-drop simulation requested.");
    } else if (action === "open-vlc") {
      await openExternalPlayer();
    } else if (action === "history-back") {
      await goBackInHistory();
    } else if (action === "prev-episode") {
      await switchEpisode("prev");
    } else if (action === "next-episode") {
      await switchEpisode("next");
    } else if (action === "ping-nodes") {
      await pingNodes();
    } else if (action === "retry-view") {
      await renderPage();
    } else if (action === "discover-more") {
      state.discoverPage += 1;
      await renderDiscover(true);
    } else if (action === "load-more-grid") {
      loadMoreMediaGrid(target.dataset.gridId);
    } else if (action === "music-more") {
      state.musicOffset += 20;
      await renderMusic();
    } else if (action === "clear-history") {
      try {
        await api("/api/v1/history", { method: "DELETE" });
        state.historyCount = 0;
        await renderHistory();
      } catch (error) { showToast(error.message, "error"); }
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.id === "sort-select") {
      state.sort = event.target.value;
      renderBrowse();
    } else if (event.target.id === "discover-type") {
      state.discoverType = event.target.value;
      state.discoverPage = 1;
      state.discoverItems = [];
      renderDiscover(false);
    } else if (event.target.id === "protocol-select") {
      state.protocol = event.target.value;
      renderBrowseGrid();
    } else if (event.target.id === "volume-control") {
      const video = $("#stream-video");
      if (video) video.volume = Number(event.target.value);
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "search-input") {
      clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(() => search(event.target.value), 160);
    } else if (event.target.name === "feedUrl" && event.target.form &&
        event.target.form.id === "provider-form") {
      state.providerAdditionalUrls = [];
    } else if (event.target.id === "catalog-grid-search") {
      state.catalogGridSearch = event.target.value;
      const globalSearch = $("#search-input");
      if (globalSearch) globalSearch.value = event.target.value;
      renderBrowseGrid();
    } else if (event.target.id === "seekbar") {
      const video = $("#stream-video");
      if (video && Number.isFinite(video.duration)) {
        video.currentTime = video.duration * Number(event.target.value) / 1000;
      }
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.name === "type" && event.target.form &&
        event.target.form.id === "media-form") {
      const episodeFields = $(".episode-fields", event.target.form);
      episodeFields.hidden = event.target.value !== "series";
    }
  });

  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!image || !image.classList || !image.classList.contains("user-poster")) return;
    const wrapper = image.closest(".poster-wrap");
    if (!wrapper) {
      image.remove();
      return;
    }
    const playButton = document.createElement("button");
    playButton.className = "media-play";
    playButton.dataset.play = wrapper.dataset.play;
    playButton.setAttribute("aria-label", wrapper.getAttribute("aria-label") || "Play");
    playButton.textContent = "▶ Play";
    wrapper.replaceWith(playButton);
  }, true);

  document.addEventListener("submit", (event) => {
    if (event.target.id === "discover-form") {
      event.preventDefault();
      state.discoverQuery = new FormData(event.target).get("query").trim();
      state.discoverPage = 1;
      state.discoverItems = [];
      return renderDiscover(false);
    }
    if (event.target.id === "music-search-form") {
      event.preventDefault();
      state.musicQuery = new FormData(event.target).get("query").trim();
      state.musicOffset = 0;
      state.musicTracks = [];
      return renderMusic();
    }
    if (event.target.id === "provider-settings-form") {
      event.preventDefault();
      const fields = new FormData(event.target);
      const region = text(fields.get("region")).trim().toUpperCase();
      const status = $(".form-status", event.target);
      if (!/^[A-Z]{2}$/.test(region)) {
        status.textContent = "Enter a two-letter region code.";
        return;
      }
      const previousToken = state.providers.tmdbToken;
      state.providers = {
        tmdbEnabled: fields.has("tmdbEnabled"),
        tmdbToken: text(fields.get("tmdbToken")).trim(),
        region: region,
        jamendoEnabled: fields.has("jamendoEnabled"),
        jamendoClientId: text(fields.get("jamendoClientId")).trim()
      };
      if (previousToken !== state.providers.tmdbToken) {
        state.tmdbDetailCache.clear();
        state.tmdbAvailabilityCache.clear();
      }
      persistProviderSettings();
      status.textContent = "Settings saved in this browser.";
      showToast("Provider settings saved.");
      return;
    }
    if (event.target.id === "provider-form") {
      event.preventDefault();
      return submitProviderFeed(event.target, state.providerAdditionalUrls);
    }
    if (event.target.id === "mount-form") {
      event.preventDefault();
      return submitMount(event.target);
    }
    if (event.target.id === "node-form") {
      event.preventDefault();
      const fields = new FormData(event.target);
      api("/api/v1/nodes", {
        method: "POST",
        body: { name: fields.get("name"), url: fields.get("url"), protocol: fields.get("protocol") }
      }).then(async () => {
        event.target.reset();
        await renderSources();
        showToast("Connector registered.");
      }).catch((error) => showToast(error.message, "error"));
    }
    if (event.target.id === "media-form") {
      event.preventDefault();
      return submitMedia(event.target);
    }
  });

  $("#theme-toggle").addEventListener("click", () => {
    state.dark = !state.dark;
    setTheme();
  });
  $("#player-modal").addEventListener("click", closeOnBackdrop);
  $("#provider-info-modal").addEventListener("click", (event) => {
    if (event.target === $("#provider-info-modal")) closeProviderInfo();
  });
  $("#mobile-menu").addEventListener("click", () => {
    $("#sidebar").classList.add("mobile-open");
    $("#mobile-backdrop").classList.add("open");
  });
  $("#mobile-backdrop").addEventListener("click", () => {
    $("#sidebar").classList.remove("mobile-open");
    $("#mobile-backdrop").classList.remove("open");
  });
  $("#sync-button").addEventListener("click", pingNodes);
  $("#notifications-button").addEventListener("click", () => {
    const panel = $("#notification-panel");
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      panel.innerHTML = '<strong>Recent engine events</strong><div class="console" style="margin-top:10px">' +
        (state.logs.length ? state.logs.slice(-8).map((line) =>
          '<p>› ' + escapeHtml(line) + '</p>').join("") : "<p>› No new events</p>") +
        '</div>';
    }
  });
  $("#search-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const first = $("#search-results [data-play]");
      if (first) playById(first.dataset.play, true);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if ($("#player-modal").classList.contains("open")) closePlayer();
      if ($("#provider-info-modal").classList.contains("open")) closeProviderInfo();
      if (state.route === "title" &&
          !$("#player-modal").classList.contains("open") &&
          !$("#provider-info-modal").classList.contains("open")) closeTitleDetails();
      $("#search-results").hidden = true;
      $("#notification-panel").hidden = true;
    }
    if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      $("#search-input").focus();
    }
  });

  setTheme();
  updateTelemetry();
  state.telemetryTimer = window.setInterval(updateTelemetry, 1800);
  renderPage();
})();
