# AGENTS.md: Live Weather PWA

Standalone, keyless, shareable iOS Live Weather PWA hosted on GitHub Pages with no build step, combining 8-model Open-Meteo consensus forecasts, live NEA Singapore and US NWS ground-station observations, and bundled trip stops.

## Architecture
- **Entry & UI:** `index.html`, `styles.css` ("Field Notes" design system), `manifest.webmanifest`, `sw.js`.
- **Core logic:** `weather-engine.js` (8-model Open-Meteo consensus, suffixed-key resolution, gust spread, Wind & Mountain 3-hour matrix, NEA/NWS station matching, Daily Summary text), `app.js` (UI rendering, IndexedDB cache, GPS/BigDataCloud lookup, 1-request Compare sheet, lazy Windy/Meteoblue/Windguru panels, share links).
- **Data & vendor:** `trip-stops.json` (public stop names, coordinates, and timezones, never travel dates, synced from `kj-agy-skills`), `vendor/fonts/bricolage-grotesque.woff2`, `topo.svg`.

## Required Verification Commands
Run these after code edits (identical to `.github/workflows/ci.yml`):
```bash
node --check weather-engine.js && node --check app.js && node --check sw.js
node --test tests/*.test.mjs
node tests/smoke.mjs
```
`tests/smoke.mjs` requires local Chrome or Chromium (`CHROME_BIN`, `google-chrome`, or `chromium`).

## Hard Invariants
- **Shared GitHub Pages origin with `city-flow-app` and `w-trek-guide`:** These apps share Cache Storage and the 5 MB `localStorage` quota on `keejinyong.github.io`. In `sw.js`, delete only caches starting with `CACHE_PREFIX` (`live-weather-shell-`). Store cached forecasts in IndexedDB (capped to the newest 32 places), never in `localStorage`.
- **Service worker deploys:** Whenever changing shell files (`.html`, `.css`, `.js`, fonts, icons), update `SHELL_ASSETS` and increment `CACHE_NAME` in `sw.js`. Keep `trip-stops.json` network-first with a short timeout.
- **Keyless, fast, and bounded network calls:** Keep Open-Meteo, NEA, and NWS requests keyless with explicit header + body timeouts (12 s). Keep Compare Cities as a single multi-coordinate Open-Meteo request that aborts cleanly when the modal closes. Keep Windy/Meteoblue/Windguru views lazy-loaded so startup and offline launches stay instant.
- **Public repository privacy:** Never commit API keys, passkeys, or private traveller details (`trip-stops.json` stays plain public stop metadata).

## Scoped Rules (`.agents/rules/`)
- `pwa-and-offline-cache.md` (service worker, IndexedDB cache diet, multi-model consensus & timeouts)
- `weather-ui-and-testing.md` (Field Notes styling, phone card order, CLS guardrails, tests)
