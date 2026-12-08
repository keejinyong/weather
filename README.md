# Live Weather PWA

A standalone, keyless, shareable iOS Weather PWA published at `https://keejinyong.github.io/weather/`, focused on maximum live accuracy for current local date, GPS location, and pinned cities. This public repository ships UI-only static assets with no personal trip data or credentials bundled inside.

## Features

- **Multi-Model Consensus + Spread:** Queries Open-Meteo across Regional High-Res (`best_match`), ECMWF AIFS AI (`ecmwf_aifs025_single`), ECMWF IFS 9km (`ecmwf_ifs`), DWD ICON (`icon_seamless`), and NOAA GFS (`gfs_seamless`), interpolates sub-hour values to current local minutes, and automatically detects when `best_match` mirrors a global model so no model is double-counted.
- **Live Ground-Station Observations:** Matches nearest real-time automated station readings within distance and staleness gates from **NEA Singapore** (minute-by-minute temperature, relative humidity, 5-min rainfall, 2-hr planning-area forecast, and WBGT heat stress) and **US NWS** (`api.weather.gov` station observations and active weather alerts), showing explicit sensor delta vs model consensus.
- **Current Date, 15-Min Nowcast & 10-Day Focus:** Displays 2-hour 15-minute rain bars on Today, an inline SVG hourly temperature curve with model spread, UV index & US AQI (Open-Meteo Air Quality), and a 10-day local-timezone Date Focus strip.
- **GPS & Credential-Free Share Links:** Supports **Here Now** GPS with cached BigDataCloud reverse geocoding, worldwide city search, and a **Compare Cities** sheet. Share URLs encode only city names, coordinates, active selection, optional non-today date, and `°C`/`°F` unit (`?c=...&a=...&u=...`).
- **Optional Same-Origin City Flow Import:** Because `https://keejinyong.github.io/weather/` shares the `https://keejinyong.github.io` origin with [City Flow](https://keejinyong.github.io/city-flow-app/), it can automatically read cached City Flow city coordinates from browser `localStorage` without exposing private Sheet URLs or passcodes in share links.

## Setup (iPhone / iPad)

1. Open `https://keejinyong.github.io/weather/` in Safari.
2. Tap **Share -> Add to Home Screen** to install as a standalone app.
3. Tap **Here Now** to use current GPS location or **+ Cities** to search and pin cities worldwide.

## Tests

```bash
node --test tests/weather-engine.test.mjs
```
