---
trigger: glob
globs: "**/weather/sw.js, **/weather/manifest.webmanifest, **/weather/app.js, **/weather/weather-engine.js, **/weather/trip-stops.json"
description: "Enforce shared-origin cache isolation, IndexedDB forecast caching, request timeouts, and 8-model Open-Meteo parsing rules in Live Weather."
---
# Live Weather PWA, Offline Cache & Forecast Rules

- **Shared-origin cache isolation:** Live Weather shares its GitHub Pages origin (`keejinyong.github.io`) with `city-flow-app` and `w-trek-guide`. Keep `CACHE_PREFIX = 'live-weather-shell-'` in `sw.js` and never delete caches without that prefix.
- **Atomic shell updates:** Bump `CACHE_NAME` (currently `v14+`) whenever shell assets change, and keep `SHELL_ASSETS` aligned with `index.html` using `{ cache: 'reload' }`. Keep `trip-stops.json` in `NETWORK_FIRST` with a bounded timeout (`NETWORK_TIMEOUT_MS`).
- **IndexedDB only for forecasts:** Persist compact parsed consensus records (not raw multi-model payloads) in IndexedDB, capped to the newest 32 places in RAM and IndexedDB. Do not store forecast caches in `localStorage`.
- **Timeouts and cancellation:** Every network request must use explicit timeout deadlines across both response headers and body parsing (12 s). Cancel in-flight Compare Cities requests if the user closes the sheet early.
- **Multi-model & station parsing:** Read Open-Meteo multi-model fields (including `current` values) through suffixed-key helpers, de-duplicate `best_match` when it mirrors a global model, and enforce distance and staleness gates on NEA Singapore and US NWS station observations.
- **Lazy third-party embeds:** Keep Windy, Meteoblue, and Windguru panels strictly on-demand so they never add startup requests or fail offline launches.
