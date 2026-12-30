# Security & Threat Model: `weather`

## Trust Boundaries
- **Public / Untrusted:** Share URLs (coords, city labels, dates), external Open-Meteo / NEA / NWS / BigDataCloud JSON payloads, and third-party Windy / Meteoblue / Windguru iframe embeds.
- **Trusted:** Committed static app code, bundled `trip-stops.json` public coordinates, and client-side IndexedDB records.

## Top 3 Real Security Boundaries
1. **Public keyless repository:** Never commit API keys, passkeys, or private traveller details (`trip-stops.json` holds public stop names, coordinates, and timezones only, never travel dates).
2. **Untrusted input and XSS hygiene (`weather-engine.js`, `app.js`):** Validate share URL coordinates, dates, and labels strictly to block invalid coordinates or XSS payloads, and keep third-party provider embeds validated and strictly lazy-loaded on demand.
3. **Shared-origin isolation & bounded network calls (`sw.js`, `app.js`):** Shares `keejinyong.github.io` Cache Storage and the 5 MB `localStorage` quota with `city-flow-app` and `w-trek-guide`. Delete only caches prefixed with `live-weather-shell-`, keep forecast caches in IndexedDB (capped at 32 places), and enforce 12s timeouts across headers and body reads.

## Safe Commands That Should Not Be Over-Refused
- `node --check`, `node --test tests/*.test.mjs`, `node tests/smoke.mjs`, and read-only `git` / `gh` commands.
