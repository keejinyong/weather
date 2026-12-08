# Live Weather PWA

A standalone, keyless, shareable iOS Weather PWA published at `https://keejinyong.github.io/weather/`, focused on live forecast accuracy for current local date, GPS location, and bundled trip stops in `trip-stops.json`.

## Features

- **Multi-Model Consensus + Spread:** Queries Open-Meteo across Regional High-Res (`best_match`), ECMWF AIFS AI (`ecmwf_aifs025_single`), ECMWF IFS 9km (`ecmwf_ifs`), DWD ICON (`icon_seamless`), and NOAA GFS (`gfs_seamless`), interpolates sub-hour values to current local minutes, and automatically detects when `best_match` mirrors a global model so no model is double-counted.
- **Live Ground-Station Observations:** Matches nearest real-time automated station readings within distance and staleness gates from **NEA Singapore** (minute-by-minute temperature, relative humidity, 5-min rainfall, 2-hr planning-area forecast, and WBGT heat stress) and **US NWS** (`api.weather.gov` station observations and active weather alerts), showing explicit sensor delta vs model consensus.
- **Current Date, 15-Min Nowcast & 10-Day Focus:** Displays 2-hour 15-minute rain bars on Today, an inline SVG hourly temperature curve with model spread, UV index & US AQI (Open-Meteo Air Quality), and a 10-day local-timezone Date Focus strip.
- **Automatic Trip Stops (`trip-stops.json`):** Loads the active trip stops, coordinates, timezones, and date ranges directly from `trip-stops.json` on startup (and caches them in the service worker for offline launches) with no passkey or setup step. Manual city pins added via search stay preserved across updates.
- **GPS, Handoff & Share Links:** Supports **Here Now** GPS with cached BigDataCloud reverse geocoding, worldwide city search, one-tap City Flow handoff, and a **Compare Cities** sheet. Share URLs encode city names, coordinates, active selection, optional non-today date, and `°C`/`°F` unit (`?c=...&a=...&u=...`).

## Setup (iPhone / iPad)

1. Open `https://keejinyong.github.io/weather/` in Safari.
2. Tap **Share -> Add to Home Screen** to install as a standalone app. All stops from `trip-stops.json` load automatically.
3. Tap **Here Now** to use current GPS location or **+ Cities** to search and pin extra cities worldwide.

## Tests

```bash
node --test tests/weather-engine.test.mjs
```

