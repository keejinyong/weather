# Design & Architecture Principles: `weather`

## Visual System (Field Notes)
- Warm paper (`--paper: #F1EEE6`), pine hero (`--pine: #173B30`), trail-marker orange (`--accent: #E4572E`) reserved for "now", monospace (`--font-mono`) for all numbers, and self-hosted `Bricolage Grotesque` under `vendor/fonts/`.
- Sky conditions tint only the hero block (`body[data-theme=...]`) so the app keeps one calm identity across light and dark modes.
- Phone card order: hero verdict + Daily Summary -> alerts -> next 2-hour rain -> hourly chart -> Wind & Mountain 3-hour matrix -> 10-day strip.
- Keep copy plain and natural with no U+2014 em dashes or "zero <noun>" phrasing.

## Architecture
- `weather-engine.js`: Pure 8-model Open-Meteo consensus math, suffixed-key resolution, alias deduplication, gust severity, NEA/NWS station matching, share URL codec, and Daily Summary generator.
- `app.js`: UI rendering, IndexedDB cache (capped at 32 places), GPS/BigDataCloud lookup, 1-request Compare Cities modal, and lazy Windy/Meteoblue/Windguru panels.
- `trip-stops.json`: Plain public stop metadata synced from `kj-agy-skills`, served network-first with a short timeout.
- For complex consensus math, cache lifecycle, or Compare Cities state changes, attach a compact `generative_ui` HTML walkthrough during PR review.
