# Live Weather PWA

A standalone, keyless, shareable iOS Weather PWA published on GitHub Pages, focused on live forecast accuracy for current local date, GPS location, and bundled trip stops in `trip-stops.json`.

## Features

- **Natural-Language Daily Summary:** Sits directly under the hero temperature and translates temperature range/feels-like, rain timing, peak wind gusts and direction, visibility windows, and layering advice into a plain-English briefing on what to expect and how to prepare for Today or any selected day in the 10-day forecast (works offline).
- **8-Model MultiModel Consensus + Gust Spread:** Queries Open-Meteo in one keyless request across Regional High-Res (`best_match`), ECMWF AIFS AI, ECMWF IFS 9km (Windy flagship), DWD ICON, NOAA GFS 13km (Windguru flagship), UK Met Office 10km, Canadian GEM 15km (Windguru GDPS), and Météo-France ARPEGE (Meteoblue MultiModel). Interpolates sub-hour values to current local minutes, compares temperature and gust spread across models, and de-duplicates `best_match` when it mirrors a global model.
- **Wind & Mountain 3-Hour Table (Offline Ready):** Windguru-style 3-hourly horizontal matrix showing wind speed, compass arrow, color-coded gusts, temperature, rain mm, low/mid/high cloud layer bars, UV index, and 0°C freezing level, with instant offline switching between 8-model Consensus, GFS 13km, ECMWF 9km, and DWD ICON, plus best visibility window detection.
- **On-Demand Windy, Meteoblue & Windguru Live Views:** Collapsible lazy-loaded panel that opens interactive **Windy** radar/meteogram maps (layer + ECMWF/GFS/ICON switches), **Meteoblue** dark 3-hour and 7-day widgets for any coordinates, and official **Windguru** forecast tables (with Patagonia W Trek and Fitz Roy trailhead spot pills) without adding startup latency or breaking offline mode.
- **Live Ground-Station Observations:** Matches nearest real-time automated station readings within distance and staleness gates from **NEA Singapore** (minute-by-minute temperature, relative humidity, 5-min rainfall, 2-hr planning-area forecast, and WBGT heat stress) and **US NWS** (`api.weather.gov` station observations and active weather alerts), showing explicit sensor delta vs model consensus.
- **Current Date, 15-Min Nowcast & 10-Day Focus:** Displays 2-hour 15-minute rain bars on Today (a single "No rain in the next 2 hours" line when it's dry), an inline SVG hourly temperature curve with model spread, UV index & US AQI (Open-Meteo Air Quality), gust-aware layering advice for every forecast day, and a 10-day local-timezone Date Focus strip.
- **Automatic Trip Stops (`trip-stops.json`):** Loads the active trip stops, coordinates, timezones, and date ranges directly from `trip-stops.json` on startup (and caches them in the service worker for offline launches) with no passkey or setup step. Manual city pins added via search stay preserved across updates.
- **Offline & Fast Start:** The service worker serves the versioned app shell cache-first and installs new deploys atomically with `cache: 'reload'` (tap the toast to reload into a new version). Parsed consensus forecasts (including 3-hour per-model wind/mountain tables) are cached in IndexedDB, one compact record per place (newest 32 kept in RAM and IndexedDB), staying out of the 5 MB `localStorage` quota shared with City Flow. Every request times out cleanly after 12 seconds across both headers and body parsing. The service worker only deletes caches with its own prefix (`live-weather-shell-`).
- **GPS, Handoff & Share Links:** Supports **Here Now** GPS with cached BigDataCloud reverse geocoding, worldwide city search, one-tap City Flow handoff, and a 1-request multi-coordinate **Compare Cities** sheet (cancels if closed early). Share URLs encode city names, coordinates, active selection, optional non-today date, and `°C`/`°F` unit (`?c=...&a=...&u=...`).

## Setup (iPhone / iPad)

1. Open the app's GitHub Pages URL in Safari.
2. Tap **Share -> Add to Home Screen** to install as a standalone app. All stops from `trip-stops.json` load automatically.
3. Tap **Here Now** to use current GPS location or **+ Cities** to search and pin extra cities worldwide.

## Tests

```bash
node --test tests/weather-engine.test.mjs
node tests/smoke.mjs
```

