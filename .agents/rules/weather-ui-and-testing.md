---
trigger: glob
globs: "**/weather/styles.css, **/weather/index.html, **/weather/app.js, **/weather/tests/*.mjs"
description: "Maintain Live Weather's Field Notes design system, phone visual hierarchy, layout stability, and verification workflow."
---
# Live Weather UI & Testing Rules

- **Design language (`styles.css`):** Follow the Field Notes system: warm paper (`--paper: #F1EEE6`), pine hero (`--pine: #173B30`), trail-marker orange (`--accent: #E4572E`) reserved for "now", monospace (`--font-mono`) for all numbers, and self-hosted `Bricolage Grotesque` for display type. Sky conditions tint only the hero block (`body[data-theme=...]`) so the app keeps one identity across light and dark modes.
- **Phone card order & scannability:** Lead with the hero verdict and plain-English Daily Summary, followed by alerts, next 2-hour rain (collapsed to a single line when dry), hourly chart, Wind & Mountain 3-hour matrix, and 10-day strip.
- **Layout stability:** Reserve space for the Daily Summary card and dynamic strips so slow connections do not cause startup Cumulative Layout Shift (CLS).
- **Natural copy:** Keep Daily Summary wording and UI labels plain and readable; avoid em dashes and "zero <noun>" phrasing.
- **Verification before commit:** Run `node --check weather-engine.js && node --check app.js && node --check sw.js`, `node --test tests/*.test.mjs`, and `node tests/smoke.mjs` (when Chromium is available).
