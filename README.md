# Live Weather PWA

A standalone, keyless, shareable iOS Weather PWA published at `https://keejinyong.github.io/weather/`, focused on maximum live accuracy for current local date, GPS location, and pinned or synced trip cities. This public repository ships UI-only static assets and an optional AES-256-GCM encrypted itinerary bundle (`trip.enc.json`), keeping private travel stops and dates unreadable without your passkey.

## Features

- **Multi-Model Consensus + Spread:** Queries Open-Meteo across Regional High-Res (`best_match`), ECMWF AIFS AI (`ecmwf_aifs025_single`), ECMWF IFS 9km (`ecmwf_ifs`), DWD ICON (`icon_seamless`), and NOAA GFS (`gfs_seamless`), interpolates sub-hour values to current local minutes, and automatically detects when `best_match` mirrors a global model so no model is double-counted.
- **Live Ground-Station Observations:** Matches nearest real-time automated station readings within distance and staleness gates from **NEA Singapore** (minute-by-minute temperature, relative humidity, 5-min rainfall, 2-hr planning-area forecast, and WBGT heat stress) and **US NWS** (`api.weather.gov` station observations and active weather alerts), showing explicit sensor delta vs model consensus.
- **Current Date, 15-Min Nowcast & 10-Day Focus:** Displays 2-hour 15-minute rain bars on Today, an inline SVG hourly temperature curve with model spread, UV index & US AQI (Open-Meteo Air Quality), and a 10-day local-timezone Date Focus strip.
- **Dynamic Itinerary Sync (`#k=` Encrypted Bundle or Live Google Sheet):** Unlock `trip.enc.json` once via your 1-tap `#k=` magic link (or connect your private Apps Script Web App `#api=...&k=...` under **+ Cities**). Bare `https://keejinyong.github.io/weather/` then automatically decrypts or pulls the latest active countries, stops, and dates without hardcoding them in URLs or client code.
- **GPS, Handoff & Credential-Free Share Links:** Supports **Here Now** GPS with cached BigDataCloud reverse geocoding, worldwide city search, one-tap City Flow handoff, and a **Compare Cities** sheet. Share URLs encode only public city names, coordinates, active selection, optional non-today date, and `°C`/`°F` unit (`?c=...&a=...&u=...`) without credentials.

## Setup (iPhone / iPad)

1. Open `https://keejinyong.github.io/weather/` (or your 1-tap `#k=` magic link) in Safari.
2. Tap **Share -> Add to Home Screen** to install as a standalone app (open your `#k=` or `#api=` link inside the Home Screen app or paste it under **+ Cities** if storage was isolated).
3. Tap **Here Now** to use current GPS location or **+ Cities** to search and pin extra cities worldwide.

## Tests

```bash
node --test tests/weather-engine.test.mjs
```

