# Product Principles: `weather`

## Who This Serves & What "Good" Means
Live Weather is a standalone, keyless, shareable iOS PWA hosted on GitHub Pages that combines 8-model Open-Meteo consensus forecasts, live NEA Singapore and US NWS ground-station observations, and bundled trip stops (`trip-stops.json`).

A change is "good" when it:
- **Loads fast and stays readable on a phone:** Leads with a clear hero verdict and plain-English Daily Summary, collapses dry 2-hour rain to one line, and holds `CLS 0.0000`.
- **Stays keyless and bounded:** Open-Meteo, NEA, and NWS requests need no API keys, enforce 12s header + body timeouts, and abort Compare Cities fetches cleanly on modal close.
- **Works cleanly offline:** Serves cached forecasts from IndexedDB (newest 32 places) and keeps heavy Windy, Meteoblue, and Windguru embeds strictly lazy-loaded.

## Core Tradeoffs
- **Keyless public endpoints over paid weather APIs:** No credential management and easy link sharing, balanced by 8-model consensus weighting and station staleness/distance gates.
- **IndexedDB over `localStorage` for forecasts:** Protects the shared 5 MB `localStorage` quota on `keejinyong.github.io`.

## Explicit Performance & Quality Targets
| Metric | Target | Baseline (Dec 2026) |
| :--- | :--- | :--- |
| Local syntax + unit + Chrome `smoke.mjs` | `< 10s` (`< 2m` CI) | `4.4s` local (18 tests + smoke) |
| Startup Cumulative Layout Shift (`smoke.mjs`) | `0.0000` | `0.0000` |
| Compare Cities network fan-out | `1` multi-coordinate Open-Meteo request | `1` request (23/23 stops) |
| Request timeout ceiling (headers + body) | `12s` | `12s` |
| Uncompressed shell footprint (`index.html`, `styles.css`, `sw.js`, `vendor/`, `app.js`, `weather-engine.js`) | `< 500 KB` | `~375 KB` |
