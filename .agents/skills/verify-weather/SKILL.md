---
name: verify-weather
description: "Adversarially verify changes in weather by running JS syntax checks, unit tests, headless Chrome smoke.mjs, and offline/cache/timeout edge-case probes before shipping. Use before committing or opening a PR for functional changes, not for docs-only edits."
---
# Verify `weather` End-to-End

Run everything from the repository root (`/home/antigravity/keejinyong/weather`). Skip this workflow for docs-only edits.

1. **Run syntax, unit, and headless Chrome smoke checks (target under 10s local):**
   ```bash
   node --check weather-engine.js && node --check app.js && node --check sw.js
   node --test tests/*.test.mjs
   node tests/smoke.mjs
   ```
   Confirm `smoke.mjs` passes 8-model consensus rendering, lazy provider embeds (Windy/Meteoblue/Windguru), 1-request Compare Cities batch, and `CLS 0.0000` with no console errors.
2. **Try to break what you changed:**
   - **Shell / service worker / cache edits:** Verify `CACHE_NAME` in `sw.js` was bumped, `SHELL_ASSETS` matches `index.html`, cleanup only deletes caches prefixed with `live-weather-shell-`, and forecast caches stay in IndexedDB (max 32 places), never `localStorage`.
   - **Network / model parsing edits:** Verify explicit 12s header + body timeouts remain intact, Compare Cities aborts in-flight fetches when closed, and suffixed-key resolution handles partial nulls and sentinel `-9999` elevations.
   - **Visual UI changes (hero theme, phone card order, matrix, modals):** Run an AGY `/browser` live check on narrow mobile (`390px`) in light and dark modes in addition to `smoke.mjs`.
3. **Report exact evidence:** State commands run, wall-clock duration, CLS score, and any edge case or `/browser` check performed.
