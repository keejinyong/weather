(() => {
  'use strict';

  const E = window.WeatherEngine;
  if (!E) {
    throw new Error('WeatherEngine failed to load');
  }

  const CITIES_KEY = 'cityweather_cities_v1';
  const UNIT_KEY = 'cityweather_unit_v1';
  const CACHE_KEY = 'cityweather_cache_v1';
  const TRIP_STOPS_UPDATED_KEY = 'cityweather_trip_stops_updated_v1';
  const CACHE_TTL_MS = 3 * 60 * 1000;
  const MODELS_PARAM =
    'best_match,ecmwf_ifs,ecmwf_aifs025_single,icon_seamless,gfs_seamless,ukmo_global_deterministic_10km,gem_global,meteofrance_arpege_world';

  const DEFAULT_CITIES = [
    { id: 'starter-ny', name: 'New York', lat: 40.713, lon: -73.9934, tz: 'America/New_York', country: 'United States', countryCode: 'US', dateRange: '7-9 Dec', source: 'starter' },
  ];

  const state = {
    unit: 'c',
    cities: [],
    sharedMode: false,
    sharedCities: [],
    activeIsGps: false,
    activeIndex: 0,
    selectedDate: null,
    gpsCity: null,
    gpsStatus: 'idle', // idle | locating | ok | denied | unavailable
    gpsError: '',
    shareScope: 'city', // city | all
    trailModel: 'consensus', // consensus | gfs_seamless | ecmwf_ifs | icon_seamless
    hourlyFocusTime: null,
    providerTab: 'windy', // windy | meteoblue | windguru
    windyOverlay: 'gust', // gust | wind | rain | clouds | temp
    windyProduct: 'ecmwf', // ecmwf | gfs | icon
    meteoblueView: 'three', // three | daily
    windguruModel: 3, // 3 (GFS 13km) | 100 (WG Mix) | 43 (ICON 13km) | 59 (GDPS 15km)
    windguruSpotId: null,
    lastProviderIframeUrl: '',
    weatherByKey: new Map(),
    compareByKey: new Map(),
    compareAbortCtrl: null,
    inFlightByKey: new Map(),
    neaShared: null,
    revGeoCache: {},
    searchTimer: null,
    clockTimer: null,
    refreshTimer: null,
  };

  // --- Safe DOM & Numeric Helpers ---
  function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    if (node) node.replaceChildren();
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    return node;
  }

  // Ink line-art icons. Strokes follow currentColor; the sun, bolt, rain and
  // cloud fill come from CSS variables (--icon-sun, --icon-rain, --icon-bg) so
  // one icon reads correctly on paper, on the pine hero and in dark mode.
  function renderWeatherIconSvg(iconKey, size) {
    const px = size || 32;
    const svg = svgEl('svg', {
      class: `wx-icon wx-k-${iconKey || 'unknown'}`,
      width: px,
      height: px,
      viewBox: '0 0 64 64',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 3.6,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    });

    const addCloud = (yShift) => {
      const y = yShift || 0;
      svg.appendChild(
        svgEl('path', {
          class: 'wx-cloud',
          d: `M19 ${44 + y} H45 C50.5 ${44 + y} 55 ${39.8 + y} 55 ${34.5 + y} C55 ${29.6 + y} 51.3 ${25.6 + y} 46.5 ${25 + y} C44.8 ${18.3 + y} 38.8 ${13.5 + y} 31.6 ${13.5 + y} C23.6 ${13.5 + y} 17.5 ${19.6 + y} 16.7 ${27.4 + y} C12.4 ${28.1 + y} 9 ${32.2 + y} 9 ${37 + y} C9 ${41 + y} 13 ${44 + y} 19 ${44 + y} Z`,
        })
      );
    };

    const addSun = (cx, cy, r, rays) => {
      svg.appendChild(svgEl('circle', { class: 'wx-sun', cx, cy, r }));
      const n = rays || 8;
      for (let i = 0; i < n; i++) {
        const ang = (i * 2 * Math.PI) / n - Math.PI / 2;
        svg.appendChild(
          svgEl('line', {
            x1: (cx + Math.cos(ang) * (r + 5)).toFixed(1),
            y1: (cy + Math.sin(ang) * (r + 5)).toFixed(1),
            x2: (cx + Math.cos(ang) * (r + 9.5)).toFixed(1),
            y2: (cy + Math.sin(ang) * (r + 9.5)).toFixed(1),
          })
        );
      }
    };

    const addMoon = (cx, cy, r) => {
      const rr = r || 14;
      svg.appendChild(
        svgEl('path', {
          d: `M${cx + rr * 0.55} ${cy - rr * 0.95} A${rr} ${rr} 0 1 0 ${cx + rr} ${cy + rr * 0.45} A${rr * 0.78} ${rr * 0.78} 0 0 1 ${cx + rr * 0.55} ${cy - rr * 0.95} Z`,
        })
      );
    };

    const addDrops = (count, long) => {
      const startX = count === 4 ? 20 : count === 3 ? 23 : 27;
      for (let i = 0; i < count; i++) {
        const x = startX + i * 9;
        svg.appendChild(svgEl('line', { class: 'wx-rain', x1: x, y1: 48, x2: x - 3, y2: long ? 57 : 53 }));
      }
    };

    if (iconKey === 'sun') {
      addSun(32, 32, 11);
    } else if (iconKey === 'moon') {
      addMoon(30, 32, 16);
    } else if (iconKey === 'partly-cloudy-day') {
      addSun(42, 22, 8, 7);
      addCloud(6);
    } else if (iconKey === 'partly-cloudy-night') {
      addMoon(40, 21, 10);
      addCloud(6);
    } else if (iconKey === 'cloud') {
      addCloud(3);
    } else if (iconKey === 'fog') {
      addCloud(-5);
      for (const [y, x1, x2] of [[47, 14, 50], [54, 20, 54], [61, 12, 40]]) {
        svg.appendChild(svgEl('line', { x1, y1: y, x2, y2: y }));
      }
    } else if (iconKey === 'drizzle' || iconKey === 'rain' || iconKey === 'heavy-rain') {
      addCloud(-4);
      addDrops(iconKey === 'heavy-rain' ? 4 : iconKey === 'rain' ? 3 : 2, iconKey !== 'drizzle');
    } else if (iconKey === 'snow') {
      addCloud(-4);
      for (const [x, y] of [[22, 51], [32, 56], [42, 51], [27, 60], [37, 61]]) {
        svg.appendChild(svgEl('circle', { class: 'wx-snow', cx: x, cy: y, r: 2.4 }));
      }
    } else if (iconKey === 'thunder') {
      addCloud(-4);
      svg.appendChild(
        svgEl('polygon', {
          class: 'wx-bolt',
          points: '34,40 25,52 32,52 28,61 41,47 34,47',
          'stroke-width': 2.4,
        })
      );
    } else {
      addSun(42, 22, 8, 7);
      addCloud(6);
    }

    return svg;
  }

  let toastTimer = null;
  // onTap makes the whole toast a button (used for "tap to reload").
  function showToast(msg, onTap) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.onclick = onTap || null;
    toast.classList.toggle('is-tappable', Boolean(onTap));
    toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), onTap ? 8000 : 3200);
  }

  // --- Storage & City Flow Integration ---
  function safeJsonParse(raw) {
    try {
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function loadPersistedState() {
    const u = localStorage.getItem(UNIT_KEY);
    if (u === 'f' || u === 'c') state.unit = u;

    const saved = safeJsonParse(localStorage.getItem(CITIES_KEY));
    if (Array.isArray(saved)) {
      state.cities = saved.filter(
        (c) => c && c.name && typeof c.lat === 'number' && typeof c.lon === 'number'
      );
    }

    const cache = safeJsonParse(localStorage.getItem(CACHE_KEY));
    if (cache && typeof cache === 'object') {
      if (cache.revGeo && typeof cache.revGeo === 'object') {
        state.revGeoCache = cache.revGeo;
      }
      // Older versions kept every forecast in localStorage. Pick them up once;
      // the next save moves them to IndexedDB and shrinks this key.
      if (cache.neaShared && cache.neaShared.fetchedAt) {
        state.neaShared = cache.neaShared;
        cacheDirty.add(NEA_CACHE_KEY);
      }
      if (cache.byKey && typeof cache.byKey === 'object') {
        for (const [k, v] of Object.entries(cache.byKey)) {
          if (v && (v.consensus || v.rawOpenMeteo)) {
            state.weatherByKey.set(k, v);
            cacheDirty.add(k);
          }
        }
      }
    }
  }

  // --- Forecast cache (IndexedDB) ---
  // Store parsed consensus + minutely15 (not raw 5-model arrays) in IndexedDB,
  // one record per place, so refreshes write a small record once per batch and
  // stay out of the 5 MB localStorage quota shared with City Flow.
  const IDB_NAME = 'cityweather';
  const IDB_STORE = 'forecasts';
  const NEA_CACHE_KEY = '__nea';
  const MAX_CACHED_PLACES = 32;
  const cacheDirty = new Set();
  let idbOpen = null;
  let cacheFlushTimer = null;
  let cacheFlushing = false;
  let cacheFlushPending = false;

  function openForecastDb() {
    if (!idbOpen) {
      idbOpen = new Promise((resolve) => {
        try {
          const req = indexedDB.open(IDB_NAME, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
        } catch (_err) {
          resolve(null);
        }
      });
    }
    return idbOpen;
  }

  // Runs `work(store)` in one transaction. Resolves to the transaction's
  // outcome (true or false), or null when IndexedDB is unavailable.
  async function withForecastStore(mode, work) {
    const db = await openForecastDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, mode);
        work(tx.objectStore(IDB_STORE));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch (_err) {
        resolve(false);
      }
    });
  }

  async function restoreForecastCache() {
    let keys = [];
    let values = [];
    await withForecastStore('readonly', (store) => {
      const k = store.getAllKeys();
      const v = store.getAll();
      k.onsuccess = () => {
        keys = k.result || [];
      };
      v.onsuccess = () => {
        values = v.result || [];
      };
    });
    keys.forEach((key, i) => {
      const value = values[i];
      if (!value || !value.fetchedAt) return;
      if (key === NEA_CACHE_KEY) {
        if (!state.neaShared || state.neaShared.fetchedAt < value.fetchedAt) state.neaShared = value;
        return;
      }
      const mem = state.weatherByKey.get(key);
      if ((value.consensus || value.rawOpenMeteo) && (!mem || mem.fetchedAt < value.fetchedAt)) {
        state.weatherByKey.set(key, value);
      }
    });
    if (cacheDirty.size) persistCache();
  }

  function storableEntry(v) {
    const out = {
      fetchedAt: v.fetchedAt,
      consensus: v.consensus || null,
      minutely15: v.minutely15 || [],
      rawAirQuality: v.rawAirQuality || null,
      station: v.station || null,
      alerts: v.alerts || [],
      offline: Boolean(v.offline),
    };
    if (!out.consensus && v.rawOpenMeteo) {
      out.rawOpenMeteo = v.rawOpenMeteo;
    }
    return out;
  }

  // Marks what changed and saves shortly after, so rapid updates batch into
  // one IndexedDB transaction instead of one per place.
  function persistCache(changedKey) {
    if (changedKey) cacheDirty.add(changedKey);
    if (!cacheFlushTimer) cacheFlushTimer = setTimeout(flushForecastCache, 600);
  }

  async function flushForecastCache() {
    if (cacheFlushTimer) clearTimeout(cacheFlushTimer);
    cacheFlushTimer = null;
    if (cacheFlushing) {
      cacheFlushPending = true;
      return;
    }
    cacheFlushing = true;
    try {
      const dirty = Array.from(cacheDirty);
      cacheDirty.clear();
      const newestFirst = Array.from(state.weatherByKey.entries()).sort((a, b) => b[1].fetchedAt - a[1].fetchedAt);
      const kept = newestFirst.slice(0, MAX_CACHED_PLACES);
      const evicted = newestFirst.slice(MAX_CACHED_PLACES);
      const keptKeys = new Set(kept.map(([k]) => k));
      for (const [key] of evicted) {
        state.weatherByKey.delete(key);
      }

      const saved = await withForecastStore('readwrite', (store) => {
        for (const key of dirty) {
          if (key === NEA_CACHE_KEY) {
            if (state.neaShared) store.put(state.neaShared, NEA_CACHE_KEY);
            continue;
          }
          const v = state.weatherByKey.get(key);
          if (v && keptKeys.has(key)) store.put(storableEntry(v), key);
        }
        for (const [key] of evicted) store.delete(key);
      });

      // Re-queue dirty keys if IndexedDB existed but aborted mid-transaction
      // (for example when iOS suspends the tab), so the next flush retries them.
      if (saved === false) {
        for (const key of dirty) {
          if (key === NEA_CACHE_KEY || keptKeys.has(key)) cacheDirty.add(key);
        }
      }

      // Without IndexedDB, keep just the newest few places in localStorage.
      const fallback = saved
        ? {}
        : Object.fromEntries(kept.slice(0, 4).map(([k, v]) => [k, storableEntry(v)]));
      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            v: 2,
            revGeo: state.revGeoCache,
            ...(saved ? {} : { byKey: fallback, neaShared: state.neaShared }),
          })
        );
      } catch (_err) {
        // Ignore storage quota errors
      }
    } finally {
      cacheFlushing = false;
      if (cacheFlushPending) {
        cacheFlushPending = false;
        if (cacheDirty.size) persistCache();
      }
    }
  }

  function mergeReplacingStarters(existing, incoming) {
    if (!Array.isArray(incoming) || !incoming.length) return existing;
    const onlyStarters =
      Array.isArray(existing) && existing.length > 0 && existing.every((c) => c.source === 'starter');
    const base = onlyStarters ? [] : existing;
    return E.mergeCityLists(base, incoming);
  }

  function persistCities() {
    try {
      localStorage.setItem(CITIES_KEY, JSON.stringify(state.cities.slice(0, E.MAX_CITIES || 30)));
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  async function queryOpenMeteoGeocode(query, countryCode) {
    let url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=8&language=en&format=json`;
    if (countryCode) {
      url += `&countryCode=${encodeURIComponent(countryCode)}`;
    }
    try {
      const data = await fetchJson(url);
      return Array.isArray(data?.results) ? data.results : [];
    } catch (_err) {
      return [];
    }
  }

  async function geocodeCityName(name, countryCode, fallbackQuery) {
    const cc = String(countryCode || '').trim().toUpperCase();
    const hits = await queryOpenMeteoGeocode(name, cc);
    let chosen = null;

    if (hits.length) {
      chosen = hits.find((h) => String(h.name || '').toLowerCase().includes('national park')) || hits[0];
    }

    if (!chosen && fallbackQuery) {
      const fbHits = await queryOpenMeteoGeocode(fallbackQuery, cc);
      if (fbHits.length) chosen = fbHits[0];
    }

    if (!chosen && cc) {
      const globalHits = await queryOpenMeteoGeocode(name, '');
      if (globalHits.length) chosen = globalHits[0];
    }

    if (!chosen || typeof chosen.latitude !== 'number' || typeof chosen.longitude !== 'number') return null;
    return {
      lat: Number(chosen.latitude.toFixed(4)),
      lon: Number(chosen.longitude.toFixed(4)),
      tz: chosen.timezone || '',
      country: chosen.country || '',
      countryCode: chosen.country_code || cc || '',
      admin1: chosen.admin1 || '',
    };
  }

  async function resolveMissingCityCoords(list) {
    let changed = false;
    for (const c of list) {
      if ((typeof c.lat !== 'number' || typeof c.lon !== 'number') && c.name) {
        try {
          const hit = await geocodeCityName(c.name, c.countryCode, c.fallbackQuery);
          if (hit) {
            c.lat = hit.lat;
            c.lon = hit.lon;
            c.tz = c.tz || hit.tz;
            c.country = c.country || hit.country;
            c.countryCode = c.countryCode || hit.countryCode;
            c.needsGeocode = false;
            changed = true;
          }
        } catch (_err) {
          // Skip unresolvable name cleanly
        }
      }
    }
    return changed;
  }

  async function syncPublicTripStops(opts) {
    const quiet = Boolean(opts && opts.quiet === true);
    const force = Boolean(opts && opts.force === true);
    const renderNow = Boolean(opts && opts.renderNow === true);
    const btn = document.getElementById('trip-reload-btn');
    if (btn && force) btn.textContent = 'Reloading...';

    try {
      const data = await fetchJson('./trip-stops.json', { cache: 'no-cache' });
      if (!data || !Array.isArray(data.tripStops) || !data.tripStops.length) {
        throw new Error('trip-stops.json contains no stops');
      }

      const stopsUpdated = String(data.updatedAt || '');
      const lastUpdated = localStorage.getItem(TRIP_STOPS_UPDATED_KEY) || '';
      const hasTripSaved = state.cities.some((c) => c.source === 'trip');
      if (!force && stopsUpdated && stopsUpdated === lastUpdated && hasTripSaved) {
        return true;
      }

      const extracted = E.extractCitiesFromCityFlowPayload(data);
      if (!extracted.length) {
        throw new Error('trip-stops.json contains no valid stops');
      }
      await resolveMissingCityCoords(extracted);
      const valid = extracted.filter((c) => typeof c.lat === 'number' && typeof c.lon === 'number');
      if (!valid.length) {
        throw new Error('Could not resolve trip stop coordinates');
      }

      state.cities = E.syncTripCities(state.cities, valid);
      persistCities();
      try {
        if (stopsUpdated) {
          localStorage.setItem(TRIP_STOPS_UPDATED_KEY, stopsUpdated);
        }
        localStorage.removeItem('cityweather_bundle_key_v1');
        localStorage.removeItem('cityweather_bundle_updated_v1');
      } catch (_err) {
        // Ignore storage quota errors
      }

      state.sharedMode = false;
      state.activeIsGps = false;
      if (state.activeIndex >= state.cities.length) {
        state.activeIndex = 0;
      }

      if (!quiet) {
        showToast(`Loaded ${valid.length} trip stops`);
      }
      if (renderNow) {
        render();
        renderCitiesModal();
        loadActiveCityWeather(false);
      }
      return true;
    } catch (err) {
      const msg = err && err.message ? String(err.message) : String(err);
      if (state.cities.some((c) => c.source === 'trip')) {
        if (!quiet) showToast('Offline: showing cached trip stops');
        return true;
      }
      if (!quiet) {
        showToast(`Could not load trip stops: ${msg}`);
      }
      return false;
    } finally {
      if (btn && force) btn.textContent = 'Reload Trip Stops';
    }
  }

  function cityCacheKey(city) {
    if (!city || typeof city.lat !== 'number' || typeof city.lon !== 'number') return '';
    return `${city.lat.toFixed(3)},${city.lon.toFixed(3)}`;
  }

  function activeCityList() {
    return state.sharedMode ? state.sharedCities : state.cities;
  }

  function getActiveCity() {
    if (state.activeIsGps) {
      return state.gpsCity;
    }
    const list = activeCityList();
    if (!list.length) return null;
    const idx = Math.max(0, Math.min(state.activeIndex, list.length - 1));
    return list[idx];
  }

  // --- Data Fetching Engine ---
  const FETCH_TIMEOUT_MS = 12000;

  function createDeadlineSignal(ms, userSignal) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      const timeoutSig = AbortSignal.timeout(ms);
      if (!userSignal) {
        return { signal: timeoutSig, cleanup() {}, isTimeout: (err) => err?.name === 'TimeoutError' };
      }
      if (typeof AbortSignal.any === 'function') {
        return {
          signal: AbortSignal.any([userSignal, timeoutSig]),
          cleanup() {},
          isTimeout: (err) => err?.name === 'TimeoutError' && !userSignal.aborted,
        };
      }
    }
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, ms);
    const onUserAbort = () => ctrl.abort(userSignal.reason);
    if (userSignal) {
      if (userSignal.aborted) ctrl.abort(userSignal.reason);
      else userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
    return {
      signal: ctrl.signal,
      cleanup() {
        clearTimeout(timer);
        if (userSignal) userSignal.removeEventListener('abort', onUserAbort);
      },
      isTimeout: () => timedOut,
    };
  }

  // Gives up after `ms` across both headers and JSON body, with no dangling timers.
  async function fetchJson(url, options, ms = FETCH_TIMEOUT_MS) {
    const opts = options || {};
    const { signal, cleanup, isTimeout } = createDeadlineSignal(ms, opts.signal);
    try {
      const resp = await fetch(url, { ...opts, signal });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      return await resp.json();
    } catch (err) {
      if (isTimeout(err)) {
        throw new Error(`Timed out after ${Math.round(ms / 1000)}s`, { cause: err });
      }
      throw err;
    } finally {
      cleanup();
    }
  }

  async function fetchNeaBundleCached(force) {
    const now = Date.now();
    if (!force && state.neaShared && now - state.neaShared.fetchedAt < CACHE_TTL_MS) {
      return state.neaShared;
    }
    const urls = [
      'https://api-open.data.gov.sg/v2/real-time/api/air-temperature',
      'https://api-open.data.gov.sg/v2/real-time/api/relative-humidity',
      'https://api-open.data.gov.sg/v2/real-time/api/rainfall',
      'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast',
      'https://api-open.data.gov.sg/v2/real-time/api/weather?api=wbgt',
    ];
    const results = await Promise.allSettled(urls.map((u) => fetchJson(u)));
    const bundle = {
      fetchedAt: now,
      tempJson: results[0].status === 'fulfilled' ? results[0].value : null,
      rhJson: results[1].status === 'fulfilled' ? results[1].value : null,
      rainJson: results[2].status === 'fulfilled' ? results[2].value : null,
      forecast2hJson: results[3].status === 'fulfilled' ? results[3].value : null,
      wbgtJson: results[4].status === 'fulfilled' ? results[4].value : null,
    };
    if (bundle.tempJson || bundle.forecast2hJson || bundle.rainJson || bundle.wbgtJson) {
      state.neaShared = bundle;
      persistCache(NEA_CACHE_KEY);
    }
    return bundle;
  }

  async function fetchNwsForCoords(lat, lon) {
    const ptUrl = `https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`;
    const alUrl = `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`;
    const [ptRes, alRes] = await Promise.allSettled([fetchJson(ptUrl), fetchJson(alUrl)]);
    const alerts = alRes.status === 'fulfilled' ? E.parseNwsAlerts(alRes.value) : [];

    let station = null;
    if (ptRes.status === 'fulfilled') {
      const stationsUrl = ptRes.value?.properties?.observationStations;
      if (stationsUrl) {
        try {
          const stList = await fetchJson(stationsUrl);
          const features = Array.isArray(stList?.features) ? stList.features.slice(0, 5) : [];
          for (const feature of features) {
            const stId = feature?.properties?.stationIdentifier;
            if (!stId) continue;
            try {
              const obsJson = await fetchJson(`https://api.weather.gov/stations/${encodeURIComponent(stId)}/observations/latest`);
              const parsed = E.parseNwsObservation(feature, obsJson, lat, lon, Date.now());
              if (parsed) {
                station = parsed;
                break;
              }
            } catch (_err) {
              // Try next closest station
            }
          }
        } catch (_err) {
          // Gracefully degrade to consensus
        }
      }
    }
    return { station, alerts };
  }

  async function loadCityWeather(city, force) {
    const key = cityCacheKey(city);
    if (!key) return null;

    const existing = state.weatherByKey.get(key);
    const now = Date.now();
    const hasTrailData = Array.isArray(existing?.consensus?.trailSlots);
    if (!force && existing && !existing.offline && hasTrailData && now - existing.fetchedAt < CACHE_TTL_MS) {
      return existing;
    }

    if (state.inFlightByKey.has(key)) {
      return state.inFlightByKey.get(key);
    }

    const job = (async () => {
      const lat = city.lat.toFixed(4);
      const lon = city.lon.toFixed(4);
      const omUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day` +
        `&minutely_15=temperature_2m,precipitation,weather_code&forecast_minutely_15=12` +
        `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,uv_index,freezing_level_height,is_day` +
        `&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,weather_code,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant` +
        `&models=${MODELS_PARAM}&timezone=auto&forecast_days=10`;
      const aqUrl =
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
        `&current=uv_index,european_aqi,us_aqi,pm2_5&timezone=auto&forecast_days=1`;

      const inSg = E.isInSingaporeBox(city.lat, city.lon);
      const inUs = !inSg && E.isInUsRoughBox(city.lat, city.lon);

      const tasks = [fetchJson(omUrl), fetchJson(aqUrl)];
      if (inSg) {
        tasks.push(fetchNeaBundleCached(force));
      } else if (inUs) {
        tasks.push(fetchNwsForCoords(city.lat, city.lon));
      }

      const settled = await Promise.allSettled(tasks);
      if (settled[0].status !== 'fulfilled') {
        throw settled[0].reason || new Error('Weather API unavailable');
      }

      const rawOpenMeteo = settled[0].value;
      const rawAirQuality = settled[1].status === 'fulfilled' ? settled[1].value : null;

      let station = null;
      let alerts = [];

      if (inSg && settled[2] && settled[2].status === 'fulfilled' && settled[2].value) {
        station = E.parseNeaSingapore({
          ...settled[2].value,
          lat: city.lat,
          lon: city.lon,
          nowMs: Date.now(),
        });
        if (station?.wbgt && (station.wbgt.heatStress === 'Moderate' || station.wbgt.heatStress === 'High')) {
          alerts.push({
            id: 'nea-wbgt',
            event: `NEA Heat Stress: ${station.wbgt.heatStress} (WBGT ${station.wbgt.wbgtC}°C)`,
            severity: station.wbgt.heatStress === 'High' ? 'Severe' : 'Moderate',
            headline: `Observed at ${station.wbgt.stationName} (${station.wbgt.distanceKm} km away).`,
            description: 'Stay hydrated, pace outdoor activity, and seek shade during peak afternoon sun.',
          });
        }
      } else if (inUs && settled[2] && settled[2].status === 'fulfilled' && settled[2].value) {
        station = settled[2].value.station || null;
        alerts = settled[2].value.alerts || [];
      }

      const consensus = E.computeMultiModelConsensus(rawOpenMeteo, Date.now());
      const minutely15 = E.parseMinutely15(rawOpenMeteo);

      // Update city timezone metadata from authoritative Open-Meteo response
      if (rawOpenMeteo.timezone && !city.tz) {
        city.tz = rawOpenMeteo.timezone;
        if (!state.sharedMode && city.id !== 'gps') persistCities();
      }

      const entry = {
        fetchedAt: Date.now(),
        rawOpenMeteo,
        rawAirQuality,
        consensus,
        minutely15,
        station,
        alerts,
        offline: false,
      };
      state.weatherByKey.set(key, entry);
      persistCache(key);
      return entry;
    })();

    state.inFlightByKey.set(key, job);
    try {
      return await job;
    } catch (err) {
      if (existing) {
        existing.offline = true;
        return existing;
      }
      throw err;
    } finally {
      state.inFlightByKey.delete(key);
    }
  }

  function hydrateCachedEntry(entry) {
    if (!entry || entry.consensus || !entry.rawOpenMeteo) return entry;
    try {
      entry.consensus = E.computeMultiModelConsensus(entry.rawOpenMeteo, Date.now());
      entry.minutely15 = E.parseMinutely15(entry.rawOpenMeteo);
    } catch (_err) {
      return null;
    }
    return entry;
  }

  async function loadActiveCityWeather(force) {
    const city = getActiveCity();
    if (!city) {
      render();
      return;
    }
    setFreshness('busy', 'Updating...');
    try {
      await loadCityWeather(city, force);
      const key = cityCacheKey(city);
      const entry = state.weatherByKey.get(key);
      if (entry && entry.offline) {
        setFreshness('err', `Cached (${E.formatRelativeAge(entry.fetchedAt)})`);
      } else if (entry) {
        setFreshness('ok', `Live · ${E.formatRelativeAge(entry.fetchedAt)}`);
      }
      render();
    } catch (err) {
      setFreshness('err', 'Offline / Error');
      render();
      showToast(`Weather update failed: ${err.message || err}`);
    }
  }

  function setFreshness(status, label) {
    const dot = document.getElementById('freshness-dot');
    const lbl = document.getElementById('freshness-label');
    if (dot) dot.className = `freshness-dot ${status}`;
    if (lbl) lbl.textContent = label;
  }

  // --- Geolocation + Reverse Geocoding ---
  let regionNames = null;
  function countryNameFromCode(code) {
    const cc = String(code || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) return '';
    try {
      regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' });
      return regionNames.of(cc) || '';
    } catch (_err) {
      return '';
    }
  }

  async function reverseGeocode(lat, lon) {
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if (state.revGeoCache[key]) return state.revGeoCache[key];
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&localityLanguage=en`;
      const data = await fetchJson(url);
      const city = E.sanitizeCityName(data.city || data.locality || data.principalSubdivision || 'Current Location');
      const locality = E.sanitizeCityName(data.locality && data.locality !== city ? data.locality : '');
      const res = {
        name: city || 'Current Location',
        locality,
        country: E.sanitizeCityName(data.countryName || ''),
        countryCode: String(data.countryCode || ''),
      };
      state.revGeoCache[key] = res;
      persistCache();
      return res;
    } catch (_err) {
      return { name: 'Current Location', locality: '', country: '', countryCode: '' };
    }
  }

  function requestGps(interactive) {
    if (!('geolocation' in navigator)) {
      state.gpsStatus = 'unavailable';
      state.gpsError = 'Browser geolocation unavailable on this device.';
      if (state.activeIsGps && !state.gpsCity && activeCityList().length) {
        state.activeIsGps = false;
        state.activeIndex = 0;
      }
      render();
      if (interactive) showToast('Geolocation not supported in this browser');
      return;
    }

    state.gpsStatus = 'locating';
    render();

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const place = await reverseGeocode(lat, lon);
        state.gpsStatus = 'ok';
        state.gpsError = '';
        state.gpsCity = {
          id: 'gps',
          name: place.name,
          locality: place.locality,
          country: place.country,
          lat,
          lon,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
          source: 'gps',
        };
        if (interactive || state.activeIsGps) {
          state.activeIsGps = true;
          state.selectedDate = null;
        }
        render();
        loadActiveCityWeather(true);
      },
      (err) => {
        state.gpsStatus = err.code === 1 ? 'denied' : 'unavailable';
        state.gpsError =
          err.code === 1
            ? 'Location permission denied. Enable Location in Safari Settings or pick any city.'
            : 'Unable to determine GPS position right now.';
        if (state.activeIsGps && !state.gpsCity && activeCityList().length) {
          state.activeIsGps = false;
          state.activeIndex = 0;
          loadActiveCityWeather(false);
        }
        render();
        if (interactive) showToast(state.gpsError);
      },
      { enableHighAccuracy: false, timeout: 7500, maximumAge: 180000 }
    );
  }

  // --- Rendering ---
  function renderCityPills() {
    const bar = document.getElementById('city-pills');
    clearNode(bar);

    const gpsLabel = state.gpsCity ? `Here · ${state.gpsCity.name}` : 'Here Now';
    const gpsPill = el('button', `city-pill${state.activeIsGps ? ' active' : ''}`, gpsLabel);
    gpsPill.type = 'button';
    gpsPill.setAttribute('role', 'tab');
    gpsPill.setAttribute('aria-selected', String(state.activeIsGps));
    if (state.gpsCity) {
      const entry = hydrateCachedEntry(state.weatherByKey.get(cityCacheKey(state.gpsCity)));
      if (entry?.consensus) {
        const t = entry.station?.hasLiveTemp ? entry.station.tempC : entry.consensus.now.tempC;
        gpsPill.appendChild(el('span', 'city-pill-temp', E.formatTemp(t, state.unit, 0)));
      }
    }
    gpsPill.addEventListener('click', () => {
      if (state.gpsCity) {
        state.activeIsGps = true;
        state.selectedDate = null;
        render();
        loadActiveCityWeather(false);
      } else {
        state.activeIsGps = true;
        requestGps(true);
      }
    });
    bar.appendChild(gpsPill);

    const list = activeCityList();
    list.forEach((city, idx) => {
      const isActive = !state.activeIsGps && state.activeIndex === idx;
      const pill = el('button', `city-pill${isActive ? ' active' : ''}`, city.name);
      pill.type = 'button';
      pill.setAttribute('role', 'tab');
      pill.setAttribute('aria-selected', String(isActive));

      const entry = hydrateCachedEntry(state.weatherByKey.get(cityCacheKey(city)));
      if (entry?.consensus) {
        const t = entry.station?.hasLiveTemp ? entry.station.tempC : entry.consensus.now.tempC;
        pill.appendChild(el('span', 'city-pill-temp', E.formatTemp(t, state.unit, 0)));
      }

      pill.addEventListener('click', () => {
        state.activeIsGps = false;
        state.activeIndex = idx;
        state.selectedDate = null;
        render();
        loadActiveCityWeather(false);
      });
      bar.appendChild(pill);
    });

    const addPill = el('button', 'city-pill add-pill', '+ Cities');
    addPill.type = 'button';
    addPill.addEventListener('click', openCitiesModal);
    bar.appendChild(addPill);

    // Keep the active city tab in view without moving the page vertically
    const activePill = bar.querySelector('.city-pill.active');
    if (activePill) {
      const barRect = bar.getBoundingClientRect();
      const pillRect = activePill.getBoundingClientRect();
      if (pillRect.right > barRect.right - 12) bar.scrollLeft += pillRect.right - barRect.right + 16;
      else if (pillRect.left < barRect.left + 12) bar.scrollLeft -= barRect.left - pillRect.left + 16;
    }
  }

  function renderBanners(entry) {
    const sharedBanner = document.getElementById('shared-banner');
    sharedBanner.classList.toggle('hidden', !state.sharedMode);
    if (state.sharedMode) {
      const n = state.sharedCities.length;
      document.getElementById('save-shared-btn').textContent = n === 1 ? 'Save City' : `Save ${n} Cities`;
    }

    const gpsBanner = document.getElementById('gps-banner');
    const showGpsPrompt =
      (state.activeIsGps && !state.gpsCity) ||
      (!state.sharedMode && (state.gpsStatus === 'denied' || state.gpsStatus === 'unavailable') && !state.gpsCity);
    gpsBanner.classList.toggle('hidden', !showGpsPrompt);
    if (showGpsPrompt && state.gpsError) {
      document.getElementById('gps-banner-desc').textContent = state.gpsError;
    }

    const alertsBanner = document.getElementById('alerts-banner');
    clearNode(alertsBanner);
    const alerts = entry?.alerts || [];
    if (!alerts.length) {
      alertsBanner.classList.add('hidden');
      return;
    }
    alertsBanner.classList.remove('hidden');
    for (const a of alerts.slice(0, 3)) {
      const item = el('div', 'alert-item');
      const head = el('div', 'alert-head');
      head.appendChild(el('span', '', a.event));
      head.appendChild(el('span', 'alert-severity', a.severity));
      item.appendChild(head);
      if (a.headline) {
        item.appendChild(el('p', 'alert-desc', a.headline));
      }
      alertsBanner.appendChild(item);
    }
  }

  function setHeroTemp(node, text) {
    clearNode(node);
    const m = /^(-?\d+)(\.\d+)?°$/.exec(String(text || ''));
    if (!m) {
      node.textContent = text || '--°';
      return;
    }
    node.appendChild(el('span', 'ht-int', m[1]));
    node.appendChild(el('span', 'ht-dec', `${m[2] || ''}°`));
  }

  function renderHeroAndTheme(city, entry) {
    const cityEl = document.getElementById('hero-city');
    const subEl = document.getElementById('hero-sub');
    const clockEl = document.getElementById('hero-clock');
    const sourcePill = document.getElementById('hero-source-pill');
    const tempEl = document.getElementById('hero-temp');
    const condEl = document.getElementById('hero-condition');
    const stNoteEl = document.getElementById('hero-station-note');
    const metaEl = document.getElementById('hero-meta');
    const iconEl = document.getElementById('hero-icon');
    const sensorLine = document.getElementById('sensor-line');

    if (!city) {
      cityEl.textContent = 'Select a City';
      subEl.textContent = 'Tap + Cities to add any location worldwide.';
      clockEl.textContent = '';
      tempEl.textContent = '--°';
      condEl.textContent = 'Ready';
      return null;
    }

    cityEl.textContent = city.name;
    const subParts = [];
    if (city.locality) subParts.push(city.locality);
    if (city.dateRange) subParts.push(city.dateRange);
    if (city.country && city.country !== city.name) subParts.push(city.country);
    if (isNum(entry?.consensus?.elevationM) && entry.consensus.elevationM >= 500) {
      subParts.push(`${entry.consensus.elevationM}m`);
    }
    if (!subParts.length) {
      const country = countryNameFromCode(city.countryCode);
      if (country && country !== city.name) subParts.push(country);
    }
    if (city.source === 'gps' || city.id === 'gps') subParts.unshift('Your location');
    subEl.textContent = subParts.join(' · ');

    const tz = entry?.consensus?.timezone || city.tz || 'UTC';
    clockEl.textContent = E.formatLocalClock(tz, Date.now());

    if (!entry || !entry.consensus) {
      tempEl.textContent = '--°';
      condEl.textContent = 'Fetching live weather...';
      metaEl.textContent = '';
      stNoteEl.classList.add('hidden');
      sensorLine.classList.add('hidden');
      return null;
    }

    const todayDate = E.getLocalDateIso(tz, Date.now());
    const selectedDate = state.selectedDate || todayDate;
    const hero = E.buildHeroView({
      consensus: entry.consensus,
      station: entry.station,
      airQuality: entry.rawAirQuality,
      selectedDate,
      todayDate,
    });

    document.body.setAttribute('data-theme', hero.condition.theme || 'clear-day');

    clearNode(iconEl);
    iconEl.appendChild(renderWeatherIconSvg(hero.condition.iconKey, 84));

    if (hero.sourceMode === 'station') {
      sourcePill.textContent = 'Live Sensor';
      sourcePill.className = 'source-pill station';
      setHeroTemp(tempEl, E.formatTemp(hero.primaryTempC, state.unit, 1));
      condEl.textContent = hero.condition.label;
      if (hero.condition.stationText) {
        stNoteEl.textContent = `Observed: ${hero.condition.stationText}`;
        stNoteEl.classList.remove('hidden');
      } else {
        stNoteEl.classList.add('hidden');
      }
      metaEl.textContent = `H ${E.formatTemp(hero.hiTempC, state.unit, 0)}  L ${E.formatTemp(hero.loTempC, state.unit, 0)}  ·  Feels ${E.formatTemp(hero.feelsLikeC, state.unit, 0)}`;

      clearNode(sensorLine);
      sensorLine.classList.remove('hidden');
      sensorLine.appendChild(el('span', 'acc-tag live', 'Live Station'));
      sensorLine.appendChild(el('span', '', hero.stationBadge));
      if (isNum(hero.modelDeltaC)) {
        const sign = hero.modelDeltaC > 0 ? '+' : '';
        const deltaVal = state.unit === 'f' ? (hero.modelDeltaC * 9) / 5 : hero.modelDeltaC;
        const unitLabel = state.unit === 'f' ? '°F' : '°C';
        sensorLine.appendChild(
          el('span', 'acc-delta', `(${sign}${deltaVal.toFixed(1)}${unitLabel} vs model)`)
        );
      }
    } else if (hero.sourceMode === 'consensus') {
      sourcePill.textContent = 'Live';
      sourcePill.className = 'source-pill';
      setHeroTemp(tempEl, E.formatTemp(hero.primaryTempC, state.unit, 1));
      condEl.textContent = hero.condition.label;
      stNoteEl.classList.add('hidden');
      metaEl.textContent = `H ${E.formatTemp(hero.hiTempC, state.unit, 0)}  L ${E.formatTemp(hero.loTempC, state.unit, 0)}  ·  Feels ${E.formatTemp(hero.feelsLikeC, state.unit, 0)}`;
      sensorLine.classList.add('hidden');
    } else {
      sourcePill.textContent = E.formatDatePillLabel(selectedDate, todayDate);
      sourcePill.className = 'source-pill forecast';
      setHeroTemp(tempEl, E.formatTemp(hero.hiTempC, state.unit, 0));
      condEl.textContent = hero.condition.label;
      stNoteEl.classList.add('hidden');
      metaEl.textContent = `Low ${E.formatTemp(hero.loTempC, state.unit, 0)} · Rain ${hero.precipProb}% (${hero.precipMm} mm)`;
      sensorLine.classList.add('hidden');
    }

    return { hero, todayDate, selectedDate, tz };
  }

  // Temperature to colour stop, Celsius input
  function tempColor(c) {
    // Print-like ramp that sits on paper: slate, lake blue, lichen, ochre, trail orange, brick
    const stops = [
      [-10, [110, 106, 179]],
      [0, [76, 134, 196]],
      [8, [62, 154, 138]],
      [16, [140, 170, 70]],
      [22, [214, 158, 18]],
      [28, [228, 87, 46]],
      [35, [194, 54, 43]],
    ];
    if (!isNum(c)) return 'rgb(148,163,184)';
    if (c <= stops[0][0]) return `rgb(${stops[0][1].join(',')})`;
    for (let i = 1; i < stops.length; i++) {
      if (c <= stops[i][0]) {
        const [t0, c0] = stops[i - 1];
        const [t1, c1] = stops[i];
        const f = (c - t0) / (t1 - t0);
        return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * f)).join(',')})`;
      }
    }
    return `rgb(${stops[stops.length - 1][1].join(',')})`;
  }

  function renderDateStrip(entry, ctx) {
    const list = document.getElementById('date-pills');
    const backBtn = document.getElementById('back-today-btn');
    clearNode(list);

    if (!entry?.consensus?.daily?.length || !ctx) {
      backBtn.classList.add('hidden');
      return;
    }

    backBtn.classList.toggle('hidden', ctx.selectedDate === ctx.todayDate);

    const days = entry.consensus.daily;
    const mins = days.map((d) => d.minTempC).filter(isNum);
    const maxs = days.map((d) => d.maxTempC).filter(isNum);
    const lo = mins.length ? Math.min(...mins) : 0;
    const hi = maxs.length ? Math.max(...maxs) : 1;
    const span = Math.max(1, hi - lo);
    const nowC = ctx.hero.isToday || ctx.selectedDate === ctx.todayDate ? entry.consensus.now?.tempC : null;

    for (const day of days) {
      const isActive = day.date === ctx.selectedDate;
      const isToday = day.date === ctx.todayDate;
      const row = el('button', `day-row${isActive ? ' active' : ''}`);
      row.type = 'button';
      row.setAttribute('role', 'tab');
      row.setAttribute('aria-selected', String(isActive));

      const lbl = E.formatDatePillLabel(day.date, ctx.todayDate);
      const shortDay = isToday ? 'Today' : lbl.includes(',') ? lbl.split(',')[0] : lbl;
      const cond = E.describeWmoCode(day.weatherCode, true);
      row.setAttribute(
        'aria-label',
        `${lbl}: ${cond.label}, ${E.formatTemp(day.minTempC, state.unit, 0)} to ${E.formatTemp(day.maxTempC, state.unit, 0)}, rain ${day.precipProb}%`
      );

      // A vertical ladder: every column shares one temperature scale, so warm
      // and cold days are visible at a glance without reading numbers.
      const dayCol = el('span', 'day-name');
      dayCol.appendChild(el('span', 'day-name-main', isToday ? 'Today' : shortDay.slice(0, 3) === 'Tom' ? 'Tmrw' : shortDay.slice(0, 3)));
      dayCol.appendChild(el('span', 'day-name-sub', String(Number(day.date.slice(8, 10)))));
      row.appendChild(dayCol);

      const iconCol = el('span', 'day-icon');
      iconCol.appendChild(renderWeatherIconSvg(cond.iconKey, 26));
      row.appendChild(iconCol);

      row.appendChild(el('span', 'day-hi', E.formatTemp(day.maxTempC, state.unit, 0)));

      const track = el('span', 'day-bar');
      if (isNum(day.minTempC) && isNum(day.maxTempC)) {
        const top = ((hi - day.maxTempC) / span) * 100;
        const height = Math.max(8, ((day.maxTempC - day.minTempC) / span) * 100);
        const fill = el('span', 'day-bar-fill');
        fill.style.top = `${Math.max(0, Math.min(100 - height, top))}%`;
        fill.style.height = `${Math.min(100, height)}%`;
        fill.style.background = `linear-gradient(180deg, ${tempColor(day.maxTempC)}, ${tempColor(day.minTempC)})`;
        track.appendChild(fill);
        if (isToday && isNum(nowC)) {
          const dot = el('span', 'day-bar-now');
          dot.style.bottom = `${Math.max(0, Math.min(100, ((nowC - lo) / span) * 100))}%`;
          track.appendChild(dot);
        }
      }
      row.appendChild(track);

      row.appendChild(el('span', 'day-lo', E.formatTemp(day.minTempC, state.unit, 0)));
      row.appendChild(el('span', 'day-rain' + (day.precipProb >= 20 ? '' : ' faint'), `${day.precipProb}%`));

      row.addEventListener('click', () => {
        state.selectedDate = day.date;
        render();
        document.getElementById('hero-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      list.appendChild(row);
    }
  }

  function renderLayersCard(entry, ctx) {
    const card = document.getElementById('layers-card');
    const badgeEl = document.getElementById('layers-badge');
    const listEl = document.getElementById('layers-list');
    const chipsEl = document.getElementById('layers-chips');
    clearNode(listEl);
    clearNode(chipsEl);

    if (!entry?.consensus || !ctx) {
      card.classList.add('hidden');
      return;
    }

    const advice = E.buildLayeringAdvice({
      hero: ctx.hero,
      consensus: entry.consensus,
      station: entry.station,
      unit: state.unit,
    });

    if (!advice.layers.length) {
      card.classList.add('hidden');
      return;
    }

    card.classList.remove('hidden');
    badgeEl.textContent = advice.badge;

    for (const layer of advice.layers) {
      const li = el('li', 'layer-row');
      li.appendChild(el('span', `layer-slot slot-${layer.slot.toLowerCase()}`, layer.slot));
      li.appendChild(el('span', 'layer-item', layer.item));
      listEl.appendChild(li);
    }

    if (advice.chips.length) {
      chipsEl.classList.remove('hidden');
      for (const chip of advice.chips) {
        chipsEl.appendChild(el('span', `layer-chip tone-${chip.tone}`, chip.label));
      }
    } else {
      chipsEl.classList.add('hidden');
    }
  }

  function renderNowcast(entry, ctx) {
    const card = document.getElementById('nowcast-card');
    const barsWrap = document.getElementById('nowcast-bars');
    const summaryEl = document.getElementById('nowcast-summary');
    const neaEl = document.getElementById('nowcast-nea');

    if (!entry || !ctx) {
      card.classList.remove('hidden');
      card.classList.add('is-dry');
      neaEl.classList.add('hidden');
      summaryEl.textContent = 'Checking next 2 hours...';
      return;
    }

    if (!ctx.hero.isToday) {
      card.classList.add('hidden');
      return;
    }

    const slots = entry.minutely15 || [];
    const wetSlots = slots.filter((s) => (s.precipMm || 0) >= 0.05);
    const nea = entry.station?.provider === 'NEA Singapore' ? entry.station : null;
    const neaForecast = nea?.forecast2h?.forecast || '';
    const hasNeaRain = Boolean(
      nea && (/rain|shower|thunder|drizzle/i.test(neaForecast) || (isNum(nea.rainfallMm) && nea.rainfallMm > 0))
    );
    clearNode(barsWrap);

    // Dry days get a single line instead of a full card of empty bars.
    if (!wetSlots.length && !hasNeaRain) {
      if (!slots.length && !neaForecast) {
        card.classList.add('hidden');
        return;
      }
      card.classList.remove('hidden');
      card.classList.add('is-dry');
      neaEl.classList.add('hidden');
      summaryEl.textContent = neaForecast
        ? `No rain in the next 2 hours · NEA: ${neaForecast}`
        : 'No rain in the next 2 hours';
      return;
    }

    card.classList.remove('hidden', 'is-dry');

    const maxMm = Math.max(1.5, ...slots.map((s) => s.precipMm || 0));
    if (!wetSlots.length) {
      summaryEl.textContent = 'Dry across 15-minute radar steps; live NEA advisory below.';
    } else {
      const peak = Math.max(...wetSlots.map((s) => s.precipMm));
      summaryEl.textContent = `Rain expected around ${wetSlots[0].label} (peak ${peak.toFixed(1)} mm/15m).`;
    }

    for (const s of slots) {
      const slotEl = el('div', 'nowcast-slot');
      const track = el('div', 'nowcast-bar-track');
      const pct = s.precipMm > 0 ? Math.max(14, Math.min(100, Math.round((s.precipMm / maxMm) * 100))) : 8;
      const fill = el('div', `nowcast-bar-fill${s.precipMm > 0 ? '' : ' dry'}`);
      fill.style.height = `${pct}%`;
      track.appendChild(fill);
      slotEl.appendChild(track);
      slotEl.appendChild(el('span', 'nowcast-mm', s.precipMm > 0 ? s.precipMm.toFixed(1) : '0'));
      slotEl.appendChild(el('span', 'nowcast-time', s.label));
      barsWrap.appendChild(slotEl);
    }

    if (nea && (nea.forecast2h || isNum(nea.rainfallMm))) {
      neaEl.classList.remove('hidden');
      const parts = [];
      if (nea.forecast2h) {
        parts.push(
          `NEA 2-hr (${nea.forecast2h.area}${nea.forecast2h.validText ? `, ${nea.forecast2h.validText}` : ''}): ${nea.forecast2h.forecast}`
        );
      }
      if (isNum(nea.rainfallMm)) {
        parts.push(`Nearest rain gauge (${nea.rainfallStationName}): ${nea.rainfallMm} mm / 5m`);
      }
      neaEl.textContent = parts.join(' · ');
    } else {
      neaEl.classList.add('hidden');
    }
  }

  // Smooth Catmull-Rom style path through points
  function smoothPathD(pts) {
    if (!pts.length) return '';
    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const c1x = p1.x + (p2.x - p0.x) / 6;
      const c1y = p1.y + (p2.y - p0.y) / 6;
      const c2x = p2.x - (p3.x - p1.x) / 6;
      const c2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    return d;
  }

  const HOUR_COL = 52;

  function renderHourlyReadout(item, isNow) {
    const out = document.getElementById('hourly-readout');
    if (!out) return;
    clearNode(out);
    if (!item) return;
    out.appendChild(el('span', 'ro-time', isNow ? 'NOW' : item.hourLabel));
    const temp = el('span');
    temp.appendChild(el('strong', '', E.formatTemp(item.tempC, state.unit, 0)));
    const lo = E.formatTemp(item.minTempC, state.unit, 0);
    const hi = E.formatTemp(item.maxTempC, state.unit, 0);
    if (isNum(item.minTempC) && isNum(item.maxTempC) && lo !== hi) {
      temp.appendChild(document.createTextNode(` range ${lo.replace('°', '')} to ${hi}`));
    }
    out.appendChild(temp);
    const gust = item.windGustsKmh;
    if (isNum(gust)) {
      const tone = E.gustSeverityTone(gust);
      const dir = E.windCompassLabel(item.windDirectionDeg);
      out.appendChild(
        el(
          'span',
          tone === 'gale' ? 'ro-gale' : tone === 'strong' ? 'ro-strong' : '',
          `gusts ${E.formatWind(gust, state.unit)}${dir ? ` ${dir}` : ''}`
        )
      );
    }
    if ((item.precipProb || 0) >= 10) out.appendChild(el('span', '', `rain ${item.precipProb}%`));
  }

  // The confidence ribbon: temperature line with the spread between models
  // shaded behind it, rain chance bars, and gust arrows, one column per hour.
  // Tap any hour to read it out.
  function renderHourlyPrecision(entry, ctx) {
    const labelEl = document.getElementById('hourly-date-label');
    const svgWrap = document.getElementById('hourly-svg-wrap');
    const strip = document.getElementById('hourly-strip');
    const scroller = document.getElementById('hourly-scroll');
    clearNode(svgWrap);
    clearNode(strip);

    if (!entry?.consensus?.hourly?.length || !ctx) {
      renderHourlyReadout(null);
      return;
    }

    labelEl.textContent = E.formatDatePillLabel(ctx.selectedDate, ctx.todayDate);

    let slice = [];
    if (ctx.hero.isToday) {
      const start = Math.max(0, entry.consensus.now.hourIndex);
      slice = entry.consensus.hourly.slice(start, start + 24);
    } else {
      slice = entry.consensus.hourly.filter((h) => h.date === ctx.selectedDate);
    }

    if (!slice.length) {
      renderHourlyReadout(null);
      return;
    }

    const COL = HOUR_COL;
    const w = slice.length * COL;
    // Rain rows only take space when some hour has a real chance of rain
    const hasRain = slice.some((h) => (h.precipProb || 0) >= 15 || (h.precipMm || 0) >= 0.1);
    const T_TOP = 8;
    const T_BOT = 56;
    const R_BASE = hasRain ? 96 : T_BOT;
    const R_MAX = 26;
    const W_ARROW = R_BASE + 20;
    const W_TEXT = R_BASE + 42;
    const H = W_TEXT + 4;

    const conv = (c) => (isNum(c) ? E.convertTemp(c, state.unit) : null);
    const lows = slice.map((h) => conv(isNum(h.minTempC) ? h.minTempC : h.tempC));
    const highs = slice.map((h) => conv(isNum(h.maxTempC) ? h.maxTempC : h.tempC));
    const mids = slice.map((h) => conv(h.tempC));
    const allVals = [...lows, ...highs, ...mids].filter(isNum);

    const svg = svgEl('svg', {
      class: 'hourly-svg',
      width: w,
      height: H,
      viewBox: `0 0 ${w} ${H}`,
      role: 'img',
      'aria-label': 'Hourly temperature with model spread, rain chance and wind gusts',
    });

    if (allVals.length >= 2) {
      const minV = Math.min(...allVals);
      const maxV = Math.max(...allVals);
      const span = Math.max(3, maxV - minV);
      const yFor = (v) => T_BOT - ((v - minV) / span) * (T_BOT - T_TOP);
      const xFor = (i) => COL / 2 + i * COL;
      const fallback = (arr, i) => (isNum(arr[i]) ? arr[i] : isNum(mids[i]) ? mids[i] : minV);

      const hiPts = slice.map((_, i) => ({ x: xFor(i), y: yFor(fallback(highs, i)) }));
      const loPts = slice.map((_, i) => ({ x: xFor(i), y: yFor(fallback(lows, i)) }));
      const midPts = slice.map((_, i) => ({ x: xFor(i), y: yFor(fallback(mids, i)) }));

      const lowBack = smoothPathD(loPts.slice().reverse()).replace(/^M/, 'L');
      svg.appendChild(svgEl('path', { class: 'hs-band', d: `${smoothPathD(hiPts)} ${lowBack} Z` }));
      svg.appendChild(svgEl('path', { class: 'hs-line', d: smoothPathD(midPts) }));

      if (ctx.hero.isToday) {
        svg.appendChild(svgEl('circle', { class: 'hs-now-ring', cx: midPts[0].x, cy: midPts[0].y.toFixed(1), r: 9 }));
        svg.appendChild(svgEl('circle', { class: 'hs-now', cx: midPts[0].x, cy: midPts[0].y.toFixed(1), r: 4.5 }));
      }
    }

    if (hasRain) {
      svg.appendChild(svgEl('line', { class: 'hs-grid', x1: 0, y1: R_BASE + 0.5, x2: w, y2: R_BASE + 0.5 }));
    }

    slice.forEach((item, i) => {
      const x = COL / 2 + i * COL;
      const prob = isNum(item.precipProb) ? item.precipProb : 0;
      if (hasRain && prob > 0) {
        const bh = Math.max(2, (prob / 100) * R_MAX);
        svg.appendChild(
          svgEl('rect', {
            class: 'hs-rain',
            x: x - 7,
            y: (R_BASE - bh).toFixed(1),
            width: 14,
            height: bh.toFixed(1),
            rx: 2,
            opacity: (item.precipMm || 0) >= 0.1 ? 0.9 : 0.35,
          })
        );
        if (prob >= 20) {
          svg.appendChild(svgEl('text', { class: 'hs-rain-pct', x, y: (R_BASE - bh - 4).toFixed(1) })).textContent = `${prob}%`;
        }
      }

      const gust = item.windGustsKmh;
      if (isNum(gust)) {
        const tone = E.gustSeverityTone(gust);
        if (isNum(item.windDirectionDeg)) {
          svg.appendChild(
            svgEl('path', {
              class: `hs-arrow tone-${tone}`,
              d: 'M0,-7 L0,7 M-4,-2.5 L0,-7 L4,-2.5',
              transform: `translate(${x} ${W_ARROW}) rotate(${(item.windDirectionDeg + 180) % 360})`,
            })
          );
        }
        svg.appendChild(svgEl('text', { class: `hs-gust tone-${tone}`, x, y: W_TEXT })).textContent =
          E.formatWindSpeedNum(gust, state.unit);
      }
    });

    // Column highlight for the tapped hour; drawn first so it sits behind the marks
    // Square top so it joins the highlighted hour label above, rounded bottom
    const focusD = (x0) =>
      `M${x0},-2 h${COL - 4} v${H - 10} a12,12 0 0 1 -12,12 h${-(COL - 28)} a12,12 0 0 1 -12,-12 Z`;
    const cursor = svgEl('path', { class: 'hs-focus', d: focusD(2), visibility: 'hidden' });
    svg.insertBefore(cursor, svg.firstChild);
    svgWrap.appendChild(svg);

    slice.forEach((item, idx) => {
      const isNow = ctx.hero.isToday && idx === 0;
      const box = el('div', `hour-item${isNow ? ' now' : ''}`);
      box.appendChild(el('span', 'hour-time', isNow ? 'NOW' : item.hourLabel));
      const cond = E.describeWmoCode(item.weatherCode, item.isDay);
      box.appendChild(renderWeatherIconSvg(cond.iconKey, 24));
      box.appendChild(el('span', 'hour-temp', E.formatTemp(item.tempC, state.unit, 0)));
      strip.appendChild(box);
    });

    const focusIdx = Math.max(0, slice.findIndex((h) => h.time === state.hourlyFocusTime));
    const selectHour = (idx) => {
      const i = Math.max(0, Math.min(slice.length - 1, idx));
      state.hourlyFocusTime = slice[i].time;
      const showFocus = !(i === 0 && ctx.hero.isToday);
      cursor.setAttribute('d', focusD(i * COL + 2));
      cursor.setAttribute('visibility', showFocus ? 'visible' : 'hidden');
      Array.from(strip.children).forEach((node, k) => node.classList.toggle('is-focus', showFocus && k === i));
      renderHourlyReadout(slice[i], ctx.hero.isToday && i === 0);
    };
    selectHour(focusIdx);

    if (scroller) {
      scroller.onclick = (ev) => {
        const rect = svgWrap.getBoundingClientRect();
        selectHour(Math.floor((ev.clientX - rect.left) / COL));
      };
    }
  }

  const TRAIL_TAB_LABELS = {
    consensus: 'Consensus',
    gfs_seamless: 'GFS 13km',
    ecmwf_ifs: 'ECMWF 9km',
    icon_seamless: 'ICON',
  };

  function shortDayTag(dateIso, todayIso) {
    if (!dateIso) return '';
    if (dateIso === todayIso) return 'Today';
    const [y, m, d] = dateIso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(dt);
  }

  function renderTrailCard(entry, ctx) {
    const card = document.getElementById('trail-card');
    const subEl = document.getElementById('trail-subtitle');
    const tabsEl = document.getElementById('trail-model-tabs');
    const chipsEl = document.getElementById('trail-summary-chips');
    const tableEl = document.getElementById('trail-table');
    const footEl = document.getElementById('trail-footnote');
    if (!card || !tableEl) return;

    clearNode(tabsEl);
    clearNode(chipsEl);
    clearNode(tableEl);

    if (!entry?.consensus || !ctx) {
      card.classList.add('hidden');
      return;
    }

    const view = E.getTrailViewRows(entry.consensus, {
      selectedDate: ctx.selectedDate,
      isToday: ctx.hero.isToday,
      modelId: state.trailModel,
    });
    if (!view.rows.length || !view.summary) {
      card.classList.add('hidden');
      return;
    }

    card.classList.remove('hidden');
    const speedUnit = state.unit === 'f' ? 'mph' : 'km/h';
    subEl.textContent = ctx.hero.isToday
      ? `Next 48h · 3h steps (${speedUnit})`
      : `${E.formatDatePillLabel(ctx.selectedDate, ctx.todayDate)} · 3h (${speedUnit})`;

    for (const mid of view.availableModels) {
      const active = view.modelId === mid;
      const btn = el('button', `seg-pill${active ? ' active' : ''}`, TRAIL_TAB_LABELS[mid] || mid);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(active));
      btn.addEventListener('click', () => {
        state.trailModel = mid;
        renderTrailCard(entry, ctx);
      });
      tabsEl.appendChild(btn);
    }

    const sum = view.summary;
    const chips = [];
    if (isNum(sum.peakGustKmh)) {
      const dir = E.windCompassLabel(sum.dominantDirDeg);
      chips.push({
        label: `Peak gusts ${E.formatWind(sum.peakGustKmh, state.unit)}${dir ? ` ${dir}` : ''}`,
        tone: E.gustSeverityTone(sum.peakGustKmh),
      });
    } else if (isNum(sum.peakWindKmh)) {
      const dir = E.windCompassLabel(sum.dominantDirDeg);
      chips.push({
        label: `Peak wind ${E.formatWind(sum.peakWindKmh, state.unit)}${dir ? ` ${dir}` : ''}`,
        tone: E.gustSeverityTone(sum.peakWindKmh),
      });
    }
    if (sum.bestClearSlot) {
      const dayPrefix =
        ctx.hero.isToday && sum.bestClearSlot.date !== ctx.todayDate
          ? `${shortDayTag(sum.bestClearSlot.date, ctx.todayDate)} `
          : '';
      chips.push({
        label: `Best visibility ${dayPrefix}${sum.bestClearSlot.hourLabel} (${sum.bestClearSlot.cloudPct}% low cloud)`,
        tone: 'clear',
      });
    }
    if (isNum(sum.freezingMinM) && isNum(sum.freezingMaxM)) {
      const fzTxt =
        sum.freezingMinM === sum.freezingMaxM
          ? `0°C level ${sum.freezingMinM}m`
          : `0°C level ${sum.freezingMinM} to ${sum.freezingMaxM}m`;
      chips.push({ label: fzTxt, tone: 'freeze' });
    }

    if (chips.length) {
      chipsEl.classList.remove('hidden');
      for (const c of chips) {
        chipsEl.appendChild(el('span', `trail-chip tone-${c.tone}`, c.label));
      }
    } else {
      chipsEl.classList.add('hidden');
    }

    // Build Windguru-style horizontal matrix (sticky left metric column)
    const thead = document.createElement('thead');
    const headTr = document.createElement('tr');
    headTr.appendChild(el('th', 'trail-row-label', 'Time'));
    let prevDate = '';
    for (const r of view.rows) {
      const th = document.createElement('th');
      th.scope = 'col';
      if (r.date !== prevDate) {
        th.appendChild(el('span', 'trail-day-tag', shortDayTag(r.date, ctx.todayDate)));
        prevDate = r.date;
      }
      th.appendChild(document.createTextNode(`${r.hourLabel.slice(0, 2)}h`));
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);
    tableEl.appendChild(thead);

    const tbody = document.createElement('tbody');
    const appendMetricRow = (label, cellBuilder) => {
      const tr = document.createElement('tr');
      const th = el('th', 'trail-row-label', label);
      th.scope = 'row';
      tr.appendChild(th);
      for (const r of view.rows) {
        const td = document.createElement('td');
        cellBuilder(td, r);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    };

    appendMetricRow(`Wind`, (td, r) => {
      const wrap = el('div', 'trail-wind-cell');
      wrap.appendChild(el('span', 'trail-wind-val', E.formatWindSpeedNum(r.windKmh, state.unit)));
      if (isNum(r.windDirDeg)) {
        const dirWrap = el('span', 'trail-dir-wrap');
        const arrow = el('span', 'wind-arrow', '↓');
        arrow.style.transform = `rotate(${r.windDirDeg}deg)`;
        arrow.setAttribute('aria-hidden', 'true');
        dirWrap.appendChild(arrow);
        dirWrap.appendChild(document.createTextNode(E.windCompassLabel(r.windDirDeg)));
        wrap.appendChild(dirWrap);
      }
      td.appendChild(wrap);
    });

    if (sum.hasGusts) {
      appendMetricRow('Gusts', (td, r) => {
        if (!isNum(r.gustKmh)) {
          td.appendChild(el('span', 'trail-muted', '--'));
          return;
        }
        const tone = E.gustSeverityTone(r.gustKmh);
        td.appendChild(el('span', `gust-badge tone-${tone}`, E.formatWindSpeedNum(r.gustKmh, state.unit)));
      });
    }

    appendMetricRow('Temp', (td, r) => {
      td.textContent = E.formatTemp(r.tempC, state.unit, 0);
    });

    appendMetricRow('Rain', (td, r) => {
      if (isNum(r.precipMm) && r.precipMm >= 0.1) {
        td.appendChild(el('span', 'trail-rain-wet', r.precipMm.toFixed(1)));
      } else {
        td.appendChild(el('span', 'trail-muted', '0'));
      }
    });

    if (sum.hasClouds) {
      appendMetricRow('Cloud L·M·H', (td, r) => {
        const wrap = el('div', 'cloud-bars');
        const hasLayers = isNum(r.cloudLowPct) || isNum(r.cloudMidPct) || isNum(r.cloudHighPct);
        if (hasLayers) {
          const barRow = el('div', 'cloud-bar-row');
          for (const [val, cls] of [
            [r.cloudLowPct, 'layer-low'],
            [r.cloudMidPct, 'layer-mid'],
            [r.cloudHighPct, 'layer-high'],
          ]) {
            const bar = el('span', 'cloud-bar');
            const fill = el('span', `cloud-bar-fill ${cls}`);
            const pct = isNum(val) ? Math.max(0, Math.min(100, val)) : 0;
            fill.style.height = `${pct}%`;
            bar.appendChild(fill);
            barRow.appendChild(bar);
          }
          barRow.title = `Low ${r.cloudLowPct ?? '--'}% · Mid ${r.cloudMidPct ?? '--'}% · High ${r.cloudHighPct ?? '--'}%`;
          wrap.appendChild(barRow);
        }
        const tot = isNum(r.cloudPct) ? `${r.cloudPct}%` : isNum(r.cloudLowPct) ? `${r.cloudLowPct}%` : '--';
        wrap.appendChild(el('span', 'cloud-pct-txt', tot));
        td.appendChild(wrap);
      });
    }

    if (sum.hasUv) {
      appendMetricRow('UV', (td, r) => {
        if (!isNum(r.uvIndex) || r.uvIndex <= 0) {
          td.appendChild(el('span', 'trail-muted', '0'));
          return;
        }
        const uvRound = Math.round(r.uvIndex);
        td.appendChild(el('span', uvRound >= 6 ? 'trail-uv-hi' : '', String(uvRound)));
      });
    }

    if (sum.hasFreezingLevel) {
      appendMetricRow('0°C Lvl', (td, r) => {
        if (!isNum(r.freezingLevelM)) {
          td.appendChild(el('span', 'trail-muted', '--'));
          return;
        }
        const rounded = Math.round(r.freezingLevelM / 50) * 50;
        td.appendChild(el('span', rounded <= 1600 ? 'trail-fz-low' : '', `${rounded}m`));
      });
    }

    tableEl.appendChild(tbody);

    const modelNotes = {
      consensus: `8-model blend (ECMWF, GFS, ICON, UKMO, GEM, ARPEGE). Wind in ${speedUnit}, rain in mm. Cached offline.`,
      gfs_seamless: `NOAA GFS 13km (Windguru flagship model). Wind in ${speedUnit}, rain in mm. Cached offline.`,
      ecmwf_ifs: `ECMWF IFS 9km (Windy flagship model). Wind in ${speedUnit}, rain in mm. Cached offline.`,
      icon_seamless: `DWD ICON (shared by Windy, Windguru, and Meteoblue). Wind in ${speedUnit}, rain in mm. Cached offline.`,
    };
    footEl.textContent = modelNotes[view.modelId] || modelNotes.consensus;
  }

  function renderModelsBreakdown(entry, ctx) {
    const confPill = document.getElementById('model-confidence-pill');
    const spreadLabels = document.getElementById('model-spread-labels');
    const spreadTrack = document.getElementById('model-spread-track');
    const gustSpreadEl = document.getElementById('model-gust-spread');
    const tbody = document.getElementById('model-rows');
    const noteEl = document.getElementById('model-note');

    clearNode(spreadLabels);
    clearNode(spreadTrack);
    clearNode(tbody);

    if (!entry?.consensus || !ctx) {
      confPill.textContent = 'Waiting...';
      if (gustSpreadEl) gustSpreadEl.classList.add('hidden');
      noteEl.textContent = '';
      return;
    }

    const { hero } = ctx;
    const isToday = hero.isToday;
    const conf = hero.confidence || 'moderate';
    const spreadDisp = (state.unit === 'f' ? (hero.spreadC || 0) * 1.8 : hero.spreadC || 0).toFixed(1);
    const confLabel = conf === 'high' ? 'High' : conf === 'low' ? 'Wide Spread' : 'Moderate';
    confPill.textContent = `${confLabel} · ±${spreadDisp}°`;
    confPill.className = `confidence-pill ${conf}`;

    const rows = isToday ? entry.consensus.now.models : hero.daySummary?.models || [];
    const distinctTemps = rows
      .filter((m) => !m.isAlias)
      .map((m) => (isToday ? m.tempC : m.maxTempC))
      .filter((v) => isNum(v));

    const stationTemp = isToday && entry.station?.hasLiveTemp ? entry.station.tempC : null;
    const allTrackTemps = isNum(stationTemp) ? [...distinctTemps, stationTemp] : distinctTemps;

    if (allTrackTemps.length >= 2) {
      const tMin = Math.min(...allTrackTemps);
      const tMax = Math.max(...allTrackTemps);
      const pad = Math.max(1.0, (tMax - tMin) * 0.2);
      const scaleMin = tMin - pad;
      const scaleMax = tMax + pad;
      const pct = (v) => `${Math.max(2, Math.min(98, ((v - scaleMin) / (scaleMax - scaleMin)) * 100)).toFixed(1)}%`;

      spreadLabels.appendChild(el('span', '', `Low ${E.formatTemp(tMin, state.unit, 1)}`));
      spreadLabels.appendChild(
        el('span', '', `${isToday ? 'Now' : 'High'} ${E.formatTemp(hero.consensusTempC, state.unit, 1)}`)
      );
      spreadLabels.appendChild(el('span', '', `High ${E.formatTemp(tMax, state.unit, 1)}`));

      const mMin = Math.min(...distinctTemps);
      const mMax = Math.max(...distinctTemps);
      const rangeBar = el('div', 'spread-range');
      rangeBar.style.left = pct(mMin);
      rangeBar.style.width = `${Math.max(4, parseFloat(pct(mMax)) - parseFloat(pct(mMin))).toFixed(1)}%`;
      spreadTrack.appendChild(rangeBar);

      if (isNum(hero.consensusTempC)) {
        const pin = el('div', 'spread-pin');
        pin.style.left = pct(hero.consensusTempC);
        pin.title = 'Consensus';
        spreadTrack.appendChild(pin);
      }
      if (isNum(stationTemp)) {
        const sPin = el('div', 'spread-pin sensor');
        sPin.style.left = pct(stationTemp);
        sPin.title = 'Live Ground Sensor';
        spreadTrack.appendChild(sPin);
      }
    }

    if (gustSpreadEl) {
      const distinctGusts = rows
        .filter((m) => !m.isAlias)
        .map((m) => (isToday ? m.windGustsKmh : m.windGustsMaxKmh))
        .filter((v) => isNum(v));
      if (distinctGusts.length >= 2) {
        const gMin = Math.min(...distinctGusts);
        const gMax = Math.max(...distinctGusts);
        gustSpreadEl.textContent = `Gust spread across ${distinctGusts.length} models: ${E.formatWind(gMin, state.unit)} to ${E.formatWind(gMax, state.unit)}`;
        gustSpreadEl.classList.remove('hidden');
      } else {
        gustSpreadEl.classList.add('hidden');
      }
    }

    if (isNum(stationTemp)) {
      const tr = el('tr', 'sensor-row');
      const tdSrc = el('td', '', entry.station.provider);
      tdSrc.appendChild(el('span', 'model-sub', `${entry.station.stationName} · ${entry.station.ageMin}m ago`));
      tr.appendChild(tdSrc);
      tr.appendChild(el('td', '', E.formatTemp(stationTemp, state.unit, 1)));
      tr.appendChild(
        el(
          'td',
          '',
          isNum(entry.station.windGustsKmh) ? E.formatWind(entry.station.windGustsKmh, state.unit) : '--'
        )
      );
      tr.appendChild(
        el(
          'td',
          '',
          isNum(entry.station.rainfallMm)
            ? `${entry.station.rainfallMm} mm`
            : entry.station.forecast2h?.forecast
              ? '2h fcst'
              : 'Live'
        )
      );
      tbody.appendChild(tr);
    }

    const activeWeightSum = rows
      .filter((m) => !m.isAlias && isNum(isToday ? m.tempC : m.maxTempC))
      .reduce((acc, m) => acc + m.weight, 0);

    for (const m of rows) {
      const tr = el('tr', m.isAlias ? 'alias-row' : '');
      const tdSrc = el('td', '', m.label);
      const hasVal = isNum(isToday ? m.tempC : m.maxTempC);
      const effPct =
        hasVal && activeWeightSum > 0
          ? Math.round((m.weight / activeWeightSum) * 100)
          : Math.round(m.weight * 100);
      const tagPrefix = m.providerTag && !m.isAlias ? `${m.providerTag} · ` : '';
      const subText = m.isAlias
        ? 'Mirrors global model (not double-counted)'
        : hasVal
          ? `${tagPrefix}${effPct}%`
          : `${tagPrefix}beyond horizon`;
      tdSrc.appendChild(el('span', 'model-sub', subText));
      tr.appendChild(tdSrc);

      const gustVal = isToday ? m.windGustsKmh : m.windGustsMaxKmh;
      if (isToday) {
        tr.appendChild(el('td', '', E.formatTemp(m.tempC, state.unit, 1)));
        tr.appendChild(el('td', '', isNum(gustVal) ? E.formatWind(gustVal, state.unit) : '--'));
        tr.appendChild(el('td', '', isNum(m.precipProb) ? `${m.precipProb}%` : '--'));
      } else {
        const hi = E.formatTemp(m.maxTempC, state.unit, 0);
        const lo = E.formatTemp(m.minTempC, state.unit, 0);
        tr.appendChild(el('td', '', isNum(m.maxTempC) ? `${lo}..${hi}` : '--'));
        tr.appendChild(el('td', '', isNum(gustVal) ? E.formatWind(gustVal, state.unit) : '--'));
        tr.appendChild(
          el(
            'td',
            '',
            isNum(m.precipProb)
              ? `${m.precipProb}%`
              : isNum(m.precipMm)
                ? `${m.precipMm} mm`
                : '--'
          )
        );
      }
      tbody.appendChild(tr);
    }

    noteEl.textContent = entry.consensus.bestMatchAlias
      ? `Open-Meteo Best Match resolves to ${entry.consensus.bestMatchLabel} here and is de-duplicated automatically alongside ECMWF, GFS, ICON, UKMO, GEM, and ARPEGE.`
      : 'Combines Regional High-Res with ECMWF (Windy), NOAA GFS 13km (Windguru), DWD ICON, UKMO 10km, Canadian GEM, and Météo-France ARPEGE (Meteoblue MultiModel).';
  }

  const COND_ICON_PATHS = {
    wind: ['M3 8h11a3 3 0 1 0-3-3', 'M3 12h16a3 3 0 1 1-3 3', 'M3 16h7'],
    rain: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'],
    uv: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
    humidity: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z', 'M9 14a3 3 0 0 0 3 3'],
    sun: ['M3 18h18', 'M7 18a5 5 0 0 1 10 0', 'M12 7v3', 'M5.6 11.6l1.4 1.4', 'M18.4 11.6L17 13'],
    heat: ['M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z'],
  };

  function condIconFor(label) {
    const l = label.toLowerCase();
    if (l.includes('wind')) return 'wind';
    if (l.includes('rain')) return 'rain';
    if (l.includes('uv')) return 'uv';
    if (l.includes('humid')) return 'humidity';
    if (l.includes('day')) return 'sun';
    if (l.includes('heat')) return 'heat';
    return null;
  }

  function addConditionTile(grid, label, value, detail) {
    const tile = el('div', 'cond-tile');
    const labelEl = el('span', 'cond-label');
    const iconKey = condIconFor(label);
    if (iconKey) {
      const svg = svgEl('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      });
      for (const d of COND_ICON_PATHS[iconKey]) svg.appendChild(svgEl('path', { d }));
      labelEl.appendChild(svg);
    }
    labelEl.appendChild(document.createTextNode(label));
    tile.appendChild(labelEl);
    tile.appendChild(el('span', 'cond-value', value));
    tile.appendChild(el('span', 'cond-detail', detail));
    grid.appendChild(tile);
  }

  function renderConditionsGrid(entry, ctx) {
    const grid = document.getElementById('conditions-grid');
    clearNode(grid);
    if (!entry?.consensus || !ctx) return;

    const cNow = entry.consensus.now;
    const st = entry.station;
    const day = ctx.hero.daySummary;
    const aq = ctx.hero.airQuality;

    if (ctx.hero.isToday) {
      const wind = st?.windKmh ?? cNow.windKmh;
      const gust = st?.windGustsKmh ?? cNow.windGustsKmh;
      const dir = E.windCompassLabel(cNow.windDirectionDeg);
      const windParts = [];
      if (isNum(gust)) windParts.push(`Gusts ${E.formatWind(gust, state.unit)}`);
      if (isNum(day?.windGustsMaxKmh) && (!isNum(gust) || day.windGustsMaxKmh > gust + 5)) {
        windParts.push(`Day peak ${E.formatWind(day.windGustsMaxKmh, state.unit)}`);
      }
      addConditionTile(
        grid,
        'Wind',
        `${E.formatWind(wind, state.unit)}${dir ? ` ${dir}` : ''}`,
        windParts.length ? windParts.join(' · ') : '10m surface wind'
      );

      addConditionTile(
        grid,
        'Rain Today',
        `${Math.max(ctx.hero.precipProb || 0, day?.precipProb || 0)}%`,
        day ? `${day.precipMm} mm total` : 'Consensus chance'
      );

      addConditionTile(
        grid,
        'UV & Air',
        isNum(aq.uvIndex) ? `UV ${aq.uvIndex}` : '--',
        isNum(aq.usAqi)
          ? `${E.uvCategory(aq.uvIndex)} · AQI ${aq.usAqi}`
          : E.uvCategory(aq.uvIndex)
      );

      const hum = st?.rhPct ?? cNow.humidity;
      const dew = st?.dewPointC ?? cNow.dewPointC;
      addConditionTile(
        grid,
        'Humidity',
        isNum(hum) ? `${hum}%` : '--',
        isNum(dew) ? `Dew ${E.formatTemp(dew, state.unit, 0)} · ${E.dewPointComfort(dew)}` : `Clouds ${isNum(cNow.cloudCoverPct) ? cNow.cloudCoverPct : '--'}%`
      );

      if (day?.sunrise || day?.sunset) {
        const sr = day.sunrise ? day.sunrise.slice(11, 16) : '--:--';
        const ss = day.sunset ? day.sunset.slice(11, 16) : '--:--';
        addConditionTile(grid, 'Daylight', `${sr} → ${ss}`, 'Sunrise to sunset');
      }

      if (st?.wbgt) {
        addConditionTile(
          grid,
          'Heat Stress',
          `${st.wbgt.wbgtC}°C · ${st.wbgt.heatStress}`,
          `NEA ${st.wbgt.stationName}`
        );
      }
    } else if (day) {
      const dir = E.windCompassLabel(day.windDirectionDeg);
      const gustDetail = isNum(day.windGustsMaxKmh)
        ? `Gusts up to ${E.formatWind(day.windGustsMaxKmh, state.unit)}`
        : 'Max daily wind';
      addConditionTile(
        grid,
        'Peak Wind',
        `${E.formatWind(day.windMaxKmh, state.unit)}${dir ? ` ${dir}` : ''}`,
        gustDetail
      );
      addConditionTile(
        grid,
        'Rain',
        `${day.precipProb}%`,
        `${day.precipMm} mm · ${day.modelsWithRain}/${day.totalRainModels} models`
      );
      addConditionTile(
        grid,
        'Max UV',
        isNum(day.uvIndexMax) ? `UV ${day.uvIndexMax}` : '--',
        E.uvCategory(day.uvIndexMax)
      );
      if (day.sunrise || day.sunset) {
        addConditionTile(
          grid,
          'Daylight',
          `${day.sunrise ? day.sunrise.slice(11, 16) : '--'} → ${day.sunset ? day.sunset.slice(11, 16) : '--'}`,
          'Sunrise & sunset'
        );
      }
    }
  }

  const WINDY_OVERLAY_OPTS = [
    ['gust', 'Gusts'],
    ['wind', 'Wind'],
    ['rain', 'Rain'],
    ['clouds', 'Clouds'],
    ['temp', 'Temp'],
  ];

  const WINDY_PRODUCT_OPTS = [
    ['ecmwf', 'ECMWF'],
    ['gfs', 'GFS'],
    ['icon', 'ICON'],
  ];

  const METEOBLUE_VIEW_OPTS = [
    ['three', '3-Hour (4d)'],
    ['daily', '7-Day Daily'],
  ];

  const WINDGURU_MODEL_OPTS = [
    [3, 'GFS 13km'],
    [100, 'WG Mix'],
    [43, 'ICON 13km'],
    [59, 'GDPS 15km'],
  ];

  function addControlRow(container, label, options, currentVal, onPick) {
    const row = el('div', 'provider-control-row');
    row.appendChild(el('span', 'provider-control-label', label));
    for (const [val, txt] of options) {
      const active = val === currentVal;
      const btn = el('button', `seg-pill${active ? ' active' : ''}`, txt);
      btn.type = 'button';
      btn.addEventListener('click', () => onPick(val));
      row.appendChild(btn);
    }
    container.appendChild(row);
  }

  function renderProvidersDisclosure(city, entry) {
    const details = document.getElementById('providers-disclosure');
    const statusPill = document.getElementById('provider-status-pill');
    const tabsWrap = document.getElementById('provider-tabs');
    const controlsEl = document.getElementById('provider-controls');
    const stageEl = document.getElementById('provider-stage');
    const footEl = document.getElementById('provider-footer-row');
    if (!details || !stageEl) return;

    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const spots = city ? E.findWindguruSpotsForCity(city) : [];

    if (statusPill) {
      if (offline) {
        statusPill.textContent = 'Offline';
      } else if (spots.length > 1) {
        statusPill.textContent = `${spots.length} trail spots`;
      } else {
        statusPill.textContent = 'Live views';
      }
    }

    // Keep closed disclosure completely idle (no iframes, no network calls, zero memory)
    if (!details.open || !city) {
      clearNode(controlsEl);
      clearNode(stageEl);
      clearNode(footEl);
      state.lastProviderIframeUrl = '';
      return;
    }

    if (tabsWrap) {
      for (const btn of tabsWrap.querySelectorAll('.provider-tab')) {
        const isActive = btn.dataset.provider === state.providerTab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      }
    }

    if (!spots.some((s) => s.id === state.windguruSpotId)) {
      state.windguruSpotId = spots.length ? spots[0].id : null;
    }

    clearNode(controlsEl);
    clearNode(footEl);

    const links = E.buildProviderDeepLinks({
      lat: city.lat,
      lon: city.lon,
      spotId: state.windguruSpotId,
    });

    const showEmptyState = (title, msg, extHref, extLabel, showJumpGfs) => {
      clearNode(stageEl);
      state.lastProviderIframeUrl = '';
      const box = el('div', 'provider-empty');
      box.appendChild(el('strong', '', title));
      box.appendChild(el('span', '', msg));
      const actions = el('div', 'provider-empty-actions');
      if (showJumpGfs) {
        const jumpBtn = el('button', 'glass-btn small-btn', 'View GFS 13km Offline Table');
        jumpBtn.type = 'button';
        jumpBtn.addEventListener('click', () => {
          state.trailModel = 'gfs_seamless';
          render();
          document.getElementById('trail-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        actions.appendChild(jumpBtn);
      }
      if (extHref) {
        const a = el('a', 'glass-btn subtle-btn small-btn', extLabel);
        a.href = extHref;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        actions.appendChild(a);
      }
      box.appendChild(actions);
      stageEl.appendChild(box);
    };

    if (offline) {
      showEmptyState(
        'Live provider views need internet',
        'No signal right now. Use the Wind & Mountain 3-hour table above for offline-cached GFS 13km, ECMWF 9km, and ICON gusts, cloud layers, and freezing levels.',
        '',
        '',
        Boolean(entry?.consensus)
      );
      return;
    }

    let iframeUrl = '';
    let iframeClass = 'provider-iframe';
    let iframeTitle = 'Live weather provider';
    let footCaption = '';
    let extHref = '';
    let extLabel = '';

    if (state.providerTab === 'windy') {
      addControlRow(controlsEl, 'Layer', WINDY_OVERLAY_OPTS, state.windyOverlay, (val) => {
        state.windyOverlay = val;
        renderProvidersDisclosure(city, entry);
      });
      addControlRow(controlsEl, 'Model', WINDY_PRODUCT_OPTS, state.windyProduct, (val) => {
        state.windyProduct = val;
        renderProvidersDisclosure(city, entry);
      });
      iframeUrl = E.buildWindyEmbedUrl({
        lat: city.lat,
        lon: city.lon,
        overlay: state.windyOverlay,
        product: state.windyProduct,
        unit: state.unit,
      });
      iframeClass = 'provider-iframe windy-iframe';
      iframeTitle = `Windy live map for ${city.name}`;
      footCaption = 'Interactive Windy radar & meteogram';
      extHref = links.windy;
      extLabel = 'Open Windy ↗';
    } else if (state.providerTab === 'meteoblue') {
      addControlRow(controlsEl, 'View', METEOBLUE_VIEW_OPTS, state.meteoblueView, (val) => {
        state.meteoblueView = val;
        renderProvidersDisclosure(city, entry);
      });
      iframeUrl = E.buildMeteoblueEmbedUrl({
        lat: city.lat,
        lon: city.lon,
        view: state.meteoblueView,
        unit: state.unit,
      });
      iframeClass = `provider-iframe meteoblue-iframe${state.meteoblueView === 'daily' ? ' is-daily' : ''}`;
      iframeTitle = `Meteoblue forecast for ${city.name}`;
      footCaption = `Meteoblue dark widget (${city.lat.toFixed(2)}, ${city.lon.toFixed(2)})`;
      extHref = links.meteoblue;
      extLabel = 'Open Meteoblue ↗';
    } else {
      if (spots.length > 1) {
        addControlRow(
          controlsEl,
          'Spot',
          spots.map((s) => [s.id, s.shortName]),
          state.windguruSpotId,
          (val) => {
            state.windguruSpotId = val;
            renderProvidersDisclosure(city, entry);
          }
        );
      }
      if (spots.length) {
        addControlRow(controlsEl, 'Model', WINDGURU_MODEL_OPTS, state.windguruModel, (val) => {
          state.windguruModel = val;
          renderProvidersDisclosure(city, entry);
        });
        iframeUrl = E.buildWindguruEmbedUrl({
          spotId: state.windguruSpotId,
          modelId: state.windguruModel,
          unit: state.unit,
        });
        iframeClass = 'provider-iframe windguru-iframe';
        const activeSpot = spots.find((s) => s.id === state.windguruSpotId) || spots[0];
        iframeTitle = `Windguru forecast for ${activeSpot.name}`;
        footCaption = `Windguru spot: ${activeSpot.name}`;
        extHref = links.windguru;
        extLabel = 'Open Windguru ↗';
      } else {
        showEmptyState(
          `No public Windguru embed spot near ${city.name}`,
          'Windguru widgets require a mapped public spot ID. You can read the same NOAA GFS 13km forecast offline in Wind & Mountain above, or open the Windguru map at these coordinates.',
          links.windguru,
          'Open Windguru Map ↗',
          Boolean(entry?.consensus)
        );
        return;
      }
    }

    if (iframeUrl && iframeUrl !== state.lastProviderIframeUrl) {
      clearNode(stageEl);
      const iframe = document.createElement('iframe');
      iframe.className = iframeClass;
      iframe.src = iframeUrl;
      iframe.title = iframeTitle;
      iframe.loading = 'lazy';
      iframe.referrerPolicy = 'no-referrer';
      stageEl.appendChild(iframe);
      state.lastProviderIframeUrl = iframeUrl;
    }

    footEl.appendChild(el('span', '', footCaption));
    if (extHref) {
      const link = el('a', 'provider-ext-link', extLabel);
      link.href = extHref;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      footEl.appendChild(link);
    }
  }

  function renderBriefingCard(entry, ctx) {
    const card = document.getElementById('briefing-card');
    const titleEl = document.getElementById('briefing-title');
    const badgeEl = document.getElementById('briefing-badge');
    const headlineEl = document.getElementById('briefing-headline');
    const expectEl = document.getElementById('briefing-expect');
    const prepareEl = document.getElementById('briefing-prepare');
    if (!card) return;

    if (!entry?.consensus || !ctx) {
      card.className = 'card briefing-card is-loading';
      titleEl.textContent = "Today's Summary";
      badgeEl.textContent = 'Loading';
      headlineEl.textContent = "Preparing today's forecast...";
      expectEl.textContent = 'Pulling 8 weather models for temperature, rain timing, wind gusts, and layers.';
      clearNode(prepareEl);
      prepareEl.classList.add('hidden');
      return;
    }

    const briefing = E.buildDayBriefing({
      hero: ctx.hero,
      consensus: entry.consensus,
      station: entry.station,
      minutely15: entry.minutely15,
      unit: state.unit,
      todayDate: ctx.todayDate,
    });
    if (!briefing) {
      card.classList.add('hidden');
      return;
    }

    card.className = `card briefing-card tone-${briefing.tone || 'calm'}`;
    titleEl.textContent = ctx.hero.isToday ? "Today's Summary" : `${briefing.dayLabel} Summary`;
    badgeEl.textContent = briefing.badge;
    headlineEl.textContent = briefing.headline;
    expectEl.textContent = briefing.expectText;

    clearNode(prepareEl);
    if (briefing.prepareText) {
      prepareEl.classList.remove('hidden');
      prepareEl.appendChild(el('span', 'briefing-prepare-lead', 'How to prepare: '));
      prepareEl.appendChild(document.createTextNode(briefing.prepareText));
    } else {
      prepareEl.classList.add('hidden');
    }
  }

  function render() {
    document.getElementById('unit-toggle-btn').textContent = state.unit === 'f' ? '°F' : '°C';
    renderCityPills();

    const city = getActiveCity();
    const key = cityCacheKey(city);
    const entry = key ? hydrateCachedEntry(state.weatherByKey.get(key)) : null;

    renderBanners(entry);
    const ctx = renderHeroAndTheme(city, entry);
    renderBriefingCard(entry, ctx);
    renderDateStrip(entry, ctx);
    renderLayersCard(entry, ctx);
    renderNowcast(entry, ctx);
    renderHourlyPrecision(entry, ctx);
    renderTrailCard(entry, ctx);
    renderModelsBreakdown(entry, ctx);
    renderConditionsGrid(entry, ctx);
    renderProvidersDisclosure(city, entry);
  }

  // --- Modals: Cities, Compare, Share ---
  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
    if (id === 'compare-modal-backdrop' && state.compareAbortCtrl) {
      state.compareAbortCtrl.abort();
      state.compareAbortCtrl = null;
    }
  }

  function openCitiesModal() {
    renderCitiesModal();
    openModal('cities-modal-backdrop');
  }

  function renderCitiesModal() {
    const statusEl = document.getElementById('cf-sync-status');
    const syncedStops = state.cities.filter((c) => c.source === 'trip' || c.source === 'cityflow');
    const syncedCountries = new Set(syncedStops.map((c) => c.country).filter(Boolean));
    if (syncedStops.length) {
      const countrySuffix = syncedCountries.size ? ` across ${syncedCountries.size} countries` : '';
      statusEl.textContent = `${syncedStops.length} trip stops loaded${countrySuffix}.`;
    } else {
      statusEl.textContent = 'Tap Reload Trip Stops to restore the bundled itinerary.';
    }

    const listEl = document.getElementById('saved-cities-list');
    clearNode(listEl);

    if (!state.cities.length) {
      listEl.appendChild(el('li', 'saved-city-row', 'No saved cities yet. Search above to add one.'));
      return;
    }

    state.cities.forEach((city, idx) => {
      const li = el('li', 'saved-city-row');
      const main = el('div', 'saved-city-main');
      main.appendChild(el('span', 'saved-city-name', city.name));
      const meta = [
        city.dateRange || null,
        city.country || null,
        city.source === 'cityflow' ? 'City Flow' : city.source === 'trip' ? 'Trip' : null,
        `${city.lat.toFixed(2)}, ${city.lon.toFixed(2)}`,
      ]
        .filter(Boolean)
        .join(' · ');
      main.appendChild(el('span', 'saved-city-meta', meta));
      li.appendChild(main);

      const actions = el('div', 'saved-city-actions');
      if (idx > 0) {
        const up = el('button', 'mini-icon-btn', '↑');
        up.type = 'button';
        up.setAttribute('aria-label', `Move ${city.name} up`);
        up.addEventListener('click', () => {
          const tmp = state.cities[idx - 1];
          state.cities[idx - 1] = state.cities[idx];
          state.cities[idx] = tmp;
          if (!state.sharedMode && !state.activeIsGps) {
            if (state.activeIndex === idx) state.activeIndex = idx - 1;
            else if (state.activeIndex === idx - 1) state.activeIndex = idx;
          }
          persistCities();
          renderCitiesModal();
          render();
        });
        actions.appendChild(up);
      }
      if (state.cities.length > 1) {
        const del = el('button', 'mini-icon-btn danger', '✕');
        del.type = 'button';
        del.setAttribute('aria-label', `Remove ${city.name}`);
        del.addEventListener('click', () => {
          state.cities.splice(idx, 1);
          if (state.activeIndex >= state.cities.length) {
            state.activeIndex = Math.max(0, state.cities.length - 1);
          }
          persistCities();
          renderCitiesModal();
          render();
          loadActiveCityWeather(false);
        });
        actions.appendChild(del);
      }
      li.appendChild(actions);
      listEl.appendChild(li);
    });
  }

  async function handleCitySearch(query) {
    const box = document.getElementById('city-search-results');
    const q = query.trim();
    if (q.length < 2) {
      box.classList.add('hidden');
      clearNode(box);
      return;
    }
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const data = await fetchJson(url);
      const hits = data?.results || [];
      clearNode(box);
      if (!hits.length) {
        box.classList.remove('hidden');
        box.appendChild(el('div', 'search-result-btn', 'No matching cities found.'));
        return;
      }
      box.classList.remove('hidden');
      for (const hit of hits) {
        const btn = el('button', 'search-result-btn');
        btn.type = 'button';
        const left = el('div');
        left.appendChild(el('strong', '', hit.name));
        const sub = [hit.admin1, hit.country].filter(Boolean).join(', ');
        if (sub) {
          left.appendChild(el('div', 'search-res-sub', sub));
        }
        btn.appendChild(left);
        btn.appendChild(el('span', 'search-res-sub', '+ Add'));
        btn.addEventListener('click', () => {
          const newCity = {
            id: `city-${hit.id || Date.now()}`,
            name: E.sanitizeCityName(hit.name),
            lat: Number(hit.latitude.toFixed(4)),
            lon: Number(hit.longitude.toFixed(4)),
            tz: hit.timezone || '',
            country: hit.country || '',
            source: 'manual',
          };
          state.sharedMode = false;
          state.cities = E.mergeCityLists(state.cities, [newCity]);
          const addedIdx = state.cities.findIndex(
            (c) => c.name.toLowerCase() === newCity.name.toLowerCase()
          );
          state.activeIsGps = false;
          state.activeIndex = addedIdx >= 0 ? addedIdx : state.cities.length - 1;
          state.selectedDate = null;
          persistCities();
          document.getElementById('city-search-input').value = '';
          box.classList.add('hidden');
          closeModal('cities-modal-backdrop');
          render();
          loadActiveCityWeather(true);
        });
        box.appendChild(btn);
      }
    } catch (_err) {
      box.classList.add('hidden');
    }
  }

  function renderCompareModal(compareStatus) {
    const listEl = document.getElementById('compare-list');
    clearNode(listEl);

    const items = [];
    if (state.gpsCity) items.push({ city: state.gpsCity, isGps: true, idx: -1 });
    activeCityList().forEach((city, idx) => items.push({ city, isGps: false, idx }));

    if (!items.length) {
      listEl.appendChild(el('p', '', 'No cities added yet.'));
      return;
    }

    for (const item of items) {
      const { city, isGps, idx } = item;
      const key = cityCacheKey(city);
      const entry = hydrateCachedEntry(state.weatherByKey.get(key));
      const snap = !entry?.consensus ? state.compareByKey.get(key) : null;
      const isSelected = isGps ? state.activeIsGps : !state.activeIsGps && state.activeIndex === idx;
      const card = el('button', `compare-card${isSelected ? ' active' : ''}`);
      card.type = 'button';

      const left = el('div', 'compare-left');
      left.appendChild(el('span', 'compare-city', isGps ? `Here · ${city.name}` : city.name));
      const compareSub = [
        city.country && city.country !== city.name ? city.country : null,
        city.dateRange || null,
      ]
        .filter(Boolean)
        .join(' · ');
      if (compareSub) {
        left.appendChild(el('span', 'compare-dates', compareSub));
      }
      const tz = entry?.consensus?.timezone || snap?.timezone || city.tz || 'UTC';
      const clockStr = E.formatLocalTimeOnly(tz, Date.now());
      const condLabel = entry?.consensus
        ? E.describeWmoCode(entry.consensus.now.weatherCode, entry.consensus.now.isDay).shortLabel
        : snap
          ? E.describeWmoCode(snap.weatherCode, snap.isDay).shortLabel
          : 'Tap to load';
      left.appendChild(el('span', 'compare-meta', `${clockStr} · ${condLabel}`));
      card.appendChild(left);

      const right = el('div', 'compare-right');
      if (entry?.consensus) {
        const t = entry.station?.hasLiveTemp ? entry.station.tempC : entry.consensus.now.tempC;
        right.appendChild(el('div', 'compare-temp', E.formatTemp(t, state.unit, 1)));
        const rainStr = `Rain ${entry.consensus.now.precipProb}%`;
        const srcStr = entry.station?.hasLiveTemp ? entry.station.provider : `${entry.consensus.now.confidence}`;
        right.appendChild(el('div', 'compare-sub', `${rainStr} · ${srcStr}`));
      } else if (snap) {
        right.appendChild(el('div', 'compare-temp', E.formatTemp(snap.tempC, state.unit, 1)));
        const parts = [`Rain ${snap.precipProb}%`];
        if (isNum(snap.loTempC) && isNum(snap.hiTempC)) {
          parts.push(`${E.formatTemp(snap.loTempC, state.unit, 0)}/${E.formatTemp(snap.hiTempC, state.unit, 0)}`);
        }
        right.appendChild(el('div', 'compare-sub', parts.join(' · ')));
      } else {
        right.appendChild(el('div', 'compare-temp', '--°'));
        right.appendChild(el('div', 'compare-sub', compareStatus === 'error' ? 'Tap to load' : 'Loading...'));
      }
      card.appendChild(right);

      card.addEventListener('click', () => {
        state.activeIsGps = isGps;
        if (!isGps) state.activeIndex = idx;
        state.selectedDate = null;
        closeModal('compare-modal-backdrop');
        render();
        loadActiveCityWeather(false);
      });
      listEl.appendChild(card);
    }
  }

  async function openCompareModal() {
    if (state.compareAbortCtrl) {
      state.compareAbortCtrl.abort();
      state.compareAbortCtrl = null;
    }
    renderCompareModal();
    openModal('compare-modal-backdrop');

    const now = Date.now();
    const list = activeCityList().slice(0, E.MAX_CITIES || 30);
    const missing = list.filter((city) => {
      const key = cityCacheKey(city);
      if (!key) return false;
      const full = state.weatherByKey.get(key);
      if (full && !full.offline && now - full.fetchedAt < CACHE_TTL_MS) return false;
      const snap = state.compareByKey.get(key);
      if (snap && now - snap.fetchedAt < CACHE_TTL_MS) return false;
      return true;
    });
    if (!missing.length) return;

    const ctrl = new AbortController();
    state.compareAbortCtrl = ctrl;
    const lats = missing.map((c) => c.lat.toFixed(4)).join(',');
    const lons = missing.map((c) => c.lon.toFixed(4)).join(',');
    const batchUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
      '&current=temperature_2m,weather_code,is_day' +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code' +
      '&models=best_match&timezone=auto&forecast_days=1';

    try {
      const data = await fetchJson(batchUrl, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      const parsed = E.parseCompareBatchResponse(data, missing, Date.now());
      for (const snap of parsed) {
        const key = cityCacheKey(snap.city);
        if (key) state.compareByKey.set(key, snap);
      }
      renderCompareModal('done');
    } catch (_err) {
      if (!ctrl.signal.aborted) renderCompareModal('error');
    } finally {
      if (state.compareAbortCtrl === ctrl) state.compareAbortCtrl = null;
    }
  }

  function buildCurrentShareUrl() {
    const active = getActiveCity();
    const list = activeCityList();
    const tz = active ? state.weatherByKey.get(cityCacheKey(active))?.consensus?.timezone || active.tz : 'UTC';
    const todayDate = E.getLocalDateIso(tz, Date.now());

    let citiesToEncode = [];
    let aIdx = 0;
    let aGps = false;

    if (state.shareScope === 'city' && active) {
      citiesToEncode = [active];
      aIdx = 0;
      aGps = false; // Share current GPS coordinates as an explicit city pin so recipient sees the same place!
    } else {
      citiesToEncode = list;
      aIdx = state.activeIsGps ? 0 : state.activeIndex;
      aGps = state.activeIsGps && !list.length;
    }

    const qs = E.encodeShareParams({
      cities: citiesToEncode,
      activeIndex: aIdx,
      activeIsGps: aGps,
      date: state.selectedDate,
      todayDate,
      unit: state.unit,
    });
    const base = window.location.origin + window.location.pathname;
    return qs ? `${base}?${qs}` : base;
  }

  function buildPlainTextSummary() {
    const city = getActiveCity();
    if (!city) return 'Live Weather';
    const entry = hydrateCachedEntry(state.weatherByKey.get(cityCacheKey(city)));
    if (!entry?.consensus) return `${city.name} Live Weather: ${buildCurrentShareUrl()}`;
    const tz = entry.consensus.timezone || city.tz || 'UTC';
    const todayDate = E.getLocalDateIso(tz, Date.now());
    const sel = state.selectedDate || todayDate;
    const hero = E.buildHeroView({
      consensus: entry.consensus,
      station: entry.station,
      airQuality: entry.rawAirQuality,
      selectedDate: sel,
      todayDate,
    });
    const shareUrl = buildCurrentShareUrl();
    if (hero.isToday) {
      const src = hero.sourceMode === 'station' ? `${entry.station.provider} (${entry.station.stationName})` : 'Multi-model consensus';
      const gust = entry.station?.windGustsKmh ?? entry.consensus.now.windGustsKmh;
      const gustPart = isNum(gust) && gust >= 40 ? `, gusts ${E.formatWind(gust, state.unit)}` : '';
      return `${city.name} (${E.formatLocalClock(tz, Date.now())}): ${E.formatTemp(hero.primaryTempC, state.unit, 1)} (${hero.condition.label}), feels ${E.formatTemp(hero.feelsLikeC, state.unit, 1)}, H ${E.formatTemp(hero.hiTempC, state.unit, 0)} / L ${E.formatTemp(hero.loTempC, state.unit, 0)}, rain ${hero.precipProb}%${gustPart}. Source: ${src}. ${shareUrl}`;
    }
    const dayGust = hero.daySummary?.windGustsMaxKmh;
    const dayGustPart = isNum(dayGust) && dayGust >= 40 ? `, gusts ${E.formatWind(dayGust, state.unit)}` : '';
    return `${city.name} (${sel}): ${E.formatTemp(hero.loTempC, state.unit, 0)} to ${E.formatTemp(hero.hiTempC, state.unit, 0)}, ${hero.condition.label}, rain ${hero.precipProb}%${dayGustPart}. ${shareUrl}`;
  }

  function updateShareModalPreview() {
    document.getElementById('share-this-city-btn').classList.toggle('active', state.shareScope === 'city');
    document.getElementById('share-all-cities-btn').classList.toggle('active', state.shareScope === 'all');
    document.getElementById('share-url-preview').textContent = buildCurrentShareUrl();
  }

  async function copyToClipboard(text, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(okMsg);
        return true;
      }
    } catch (_err) {
      // Fall through to legacy selection copy
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(okMsg);
      return true;
    } catch (_err) {
      showToast('Copy not permitted on this browser');
      return false;
    }
  }

  function wireEvents() {
    document.getElementById('unit-toggle-btn').addEventListener('click', () => {
      state.unit = state.unit === 'c' ? 'f' : 'c';
      localStorage.setItem(UNIT_KEY, state.unit);
      render();
    });

    document.getElementById('refresh-btn').addEventListener('click', () => {
      loadActiveCityWeather(true);
    });

    document.getElementById('back-today-btn').addEventListener('click', () => {
      state.selectedDate = null;
      render();
    });

    document.getElementById('locate-btn').addEventListener('click', () => {
      requestGps(true);
    });

    document.getElementById('pick-city-fallback-btn').addEventListener('click', openCitiesModal);

    // Live provider disclosure (Windy / Meteoblue / Windguru) — lazy-loads only when opened
    const providersDetails = document.getElementById('providers-disclosure');
    if (providersDetails) {
      providersDetails.addEventListener('toggle', () => {
        const city = getActiveCity();
        const entry = city ? hydrateCachedEntry(state.weatherByKey.get(cityCacheKey(city))) : null;
        renderProvidersDisclosure(city, entry);
      });
    }

    const providerTabs = document.getElementById('provider-tabs');
    if (providerTabs) {
      providerTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.provider-tab');
        if (!btn || !btn.dataset.provider) return;
        state.providerTab = btn.dataset.provider;
        const city = getActiveCity();
        const entry = city ? hydrateCachedEntry(state.weatherByKey.get(cityCacheKey(city))) : null;
        renderProvidersDisclosure(city, entry);
      });
    }

    const refreshProvidersOnNetChange = () => {
      const city = getActiveCity();
      const entry = city ? hydrateCachedEntry(state.weatherByKey.get(cityCacheKey(city))) : null;
      renderProvidersDisclosure(city, entry);
    };
    window.addEventListener('online', refreshProvidersOnNetChange);
    window.addEventListener('offline', refreshProvidersOnNetChange);

    document.getElementById('save-shared-btn').addEventListener('click', () => {
      const incoming = state.sharedCities.map((c) => ({ ...c, source: 'trip' }));
      state.cities = mergeReplacingStarters(state.cities, incoming);
      persistCities();
      state.sharedMode = false;
      state.activeIsGps = false;
      if (state.activeIndex >= state.cities.length) {
        state.activeIndex = 0;
      }
      try {
        history.replaceState(null, '', window.location.pathname);
      } catch (_err) {
        // Ignore history restriction
      }
      render();
      showToast(`Saved ${incoming.length} city(ies) to your device`);
    });

    document.getElementById('dismiss-shared-btn').addEventListener('click', () => {
      state.sharedMode = false;
      state.activeIsGps = false;
      state.activeIndex = 0;
      try {
        history.replaceState(null, '', window.location.pathname);
      } catch (_err) {
        // Ignore history restriction
      }
      render();
      loadActiveCityWeather(false);
    });

    // Cities modal
    document.getElementById('close-cities-modal').addEventListener('click', () => closeModal('cities-modal-backdrop'));
    document.getElementById('cities-modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'cities-modal-backdrop') closeModal('cities-modal-backdrop');
    });
    document.getElementById('city-search-input').addEventListener('input', (e) => {
      if (state.searchTimer) clearTimeout(state.searchTimer);
      const val = e.target.value;
      state.searchTimer = setTimeout(() => handleCitySearch(val), 280);
    });
    document.getElementById('trip-reload-btn').addEventListener('click', () => {
      syncPublicTripStops({ quiet: false, force: true, renderNow: true });
    });

    // Compare modal
    document.getElementById('compare-btn').addEventListener('click', openCompareModal);
    document.getElementById('close-compare-modal').addEventListener('click', () => closeModal('compare-modal-backdrop'));
    document.getElementById('compare-modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'compare-modal-backdrop') closeModal('compare-modal-backdrop');
    });

    // Share modal
    document.getElementById('share-btn').addEventListener('click', () => {
      state.shareScope = 'city';
      updateShareModalPreview();
      openModal('share-modal-backdrop');
    });
    document.getElementById('close-share-modal').addEventListener('click', () => closeModal('share-modal-backdrop'));
    document.getElementById('share-modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'share-modal-backdrop') closeModal('share-modal-backdrop');
    });
    document.getElementById('share-this-city-btn').addEventListener('click', () => {
      state.shareScope = 'city';
      updateShareModalPreview();
    });
    document.getElementById('share-all-cities-btn').addEventListener('click', () => {
      state.shareScope = 'all';
      updateShareModalPreview();
    });
    document.getElementById('share-native-btn').addEventListener('click', async () => {
      const shareUrl = buildCurrentShareUrl();
      const city = getActiveCity();
      if (navigator.share) {
        try {
          await navigator.share({
            title: city ? `${city.name} Live Weather` : 'Live Weather',
            text: buildPlainTextSummary(),
            url: shareUrl,
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      await copyToClipboard(shareUrl, 'Share link copied');
    });
    document.getElementById('share-text-btn').addEventListener('click', async () => {
      await copyToClipboard(buildPlainTextSummary(), 'Weather summary copied');
    });

    // Live clock + visibility refresh
    state.clockTimer = setInterval(() => {
      const city = getActiveCity();
      const entry = city ? state.weatherByKey.get(cityCacheKey(city)) : null;
      const clockEl = document.getElementById('hero-clock');
      if (city && clockEl) {
        const tz = entry?.consensus?.timezone || city.tz || 'UTC';
        clockEl.textContent = E.formatLocalClock(tz, Date.now());
      }
      if (entry && !entry.offline) {
        setFreshness('ok', `Live · ${E.formatRelativeAge(entry.fetchedAt)}`);
      }
    }, 30000);

    state.refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadActiveCityWeather(false);
      }
    }, 5 * 60 * 1000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        loadActiveCityWeather(false);
      }
    });
  }

  // The service worker serves the app from cache and updates in the
  // background. When a new version takes over, offer a reload.
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      showToast('Live Weather updated. Tap to reload', () => window.location.reload());
    });
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }

  async function init() {
    loadPersistedState();
    wireEvents();
    registerServiceWorker();
    await restoreForecastCache();
    // Save pending forecasts before iOS suspends or closes the app.
    const flushIfPending = () => {
      if (cacheDirty.size) flushForecastCache();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushIfPending();
    });
    window.addEventListener('pagehide', flushIfPending);

    const searchParams = new URLSearchParams(window.location.search || '');
    const fromCityFlow = searchParams.get('from') === 'cityflow';
    const shared = E.decodeShareParams(window.location.search);
    if (shared.unit) state.unit = shared.unit;
    if (shared.date) state.selectedDate = shared.date;

    if (shared.hasShareData && shared.cities.length && !fromCityFlow) {
      state.sharedMode = true;
      state.sharedCities = shared.cities;
      state.activeIsGps = shared.activeIsGps;
      state.activeIndex = shared.activeIndex;
      render();
      if (state.activeIsGps) {
        requestGps(false);
      } else {
        await loadActiveCityWeather(false);
      }
      return;
    }

    // Paint saved cities and cached weather straight away. The trip-stops
    // check below needs the network and can take seconds on weak signal.
    if (!fromCityFlow && !shared.activeIsGps && state.cities.length) render();

    await syncPublicTripStops({ quiet: true, force: false, renderNow: false });

    state.activeIsGps = false;
    state.activeIndex = 0;

    if (fromCityFlow && shared.cities.length) {
      const hasSyncedTrip = state.cities.some((c) => c.source === 'trip' || c.source === 'cityflow');
      if (hasSyncedTrip) {
        state.cities = mergeReplacingStarters(state.cities, shared.cities);
        const target = shared.cities[shared.activeIndex];
        if (target) {
          const tLow = E.sanitizeCityName(target.name).toLowerCase();
          const matchIdx = state.cities.findIndex((c) => {
            if (E.sanitizeCityName(c.name).toLowerCase() === tLow) return true;
            if (isNum(c.lat) && isNum(c.lon) && isNum(target.lat) && isNum(target.lon)) {
              return E.haversineKm(c.lat, c.lon, target.lat, target.lon) < 25;
            }
            return false;
          });
          if (matchIdx >= 0) state.activeIndex = matchIdx;
        }
        persistCities();
        try {
          history.replaceState(null, '', window.location.pathname);
        } catch (_err) {
          // Ignore history restriction
        }
      } else {
        state.sharedMode = true;
        state.sharedCities = shared.cities;
        state.activeIndex = shared.activeIndex;
      }
    }

    if (!state.cities.length && !state.sharedMode) {
      state.cities = DEFAULT_CITIES.map((c) => ({ ...c }));
      persistCities();
    }

    if (!state.sharedMode && shared.activeIsGps) {
      state.activeIsGps = true;
      render();
      requestGps(false);
      return;
    }

    render();
    loadActiveCityWeather(false);

    if (!state.sharedMode && !fromCityFlow && navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((perm) => {
          if (perm.state === 'granted') {
            state.activeIsGps = true;
            requestGps(false);
          }
        })
        .catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();

