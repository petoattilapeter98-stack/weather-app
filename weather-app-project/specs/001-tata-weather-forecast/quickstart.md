# Quickstart: Tata 7-Day Weather Forecast Page

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md)

How to run the site and prove the feature works. There is no build step — what you edit in
`public/` is what ships.

## Prerequisites

- A modern browser
- Python 3 (present in this dev container) — for the local static server
- Node.js 18+ — for `node --test` only; the site itself never needs Node

No `npm install`. The project has zero dependencies.

## Run it

```bash
python3 -m http.server 8000 --directory public
```

Open <http://localhost:8000>.

> Do **not** open `public/index.html` via `file://` — ES module imports are blocked by CORS on
> the `file:` scheme and the page will silently fail to boot.

## Run the tests

```bash
node --test tests/*.test.js
```

Covers the pure logic: WMO code mapping, date and temperature formatting, response normalization
against partial and malformed payloads, and cache TTL expiry.

---

## Validation scenarios

Each scenario ties back to spec requirements. Together they cover User Stories 1–3 and every edge
case in the spec.

### V1 — The happy path (US1 · FR-001, FR-003, FR-004, FR-008)

1. Load <http://localhost:8000> with a working connection.
2. **Expect**: exactly 7 day cards, the first being today in Tata local time.
3. **Expect**: each card shows a weekday, a date, a condition label, and a high and low in
   Celsius with a `°` suffix.
4. **Expect**: "Tata, Hungary" is visible on the page.
5. **Expect**: a "last updated" stamp is visible (FR-013).

### V2 — Pixel art reads at a glance (US2 · FR-006, VS-001–VS-006)

1. Load the page and cover the text labels.
2. **Expect**: each day's condition is identifiable from the sprite alone (SC-003).
3. Zoom the browser to 200%.
4. **Expect**: sprite edges stay hard and blocky — no blur, no smoothing (VS-002).
5. **Expect**: the title uses the pixel font; dates and temperatures stay comfortably readable
   (VS-004, VS-006).

To see every sprite without waiting for the weather to change, temporarily point `main.js` at the
fixture below.

### V3 — Responsive layout (US3 · FR-012, SC-004)

1. Open devtools responsive mode; step through widths 320, 375, 768, 1280, and 1920 px.
2. **Expect**: no horizontal page scrolling at any width.
3. **Expect**: all 7 days reachable by vertical scrolling; text never clipped or overlapping.

### V4 — Data unavailable (FR-009, SC-005)

1. Clear storage: devtools → Application → Local Storage → delete `tata-weather-forecast-v1`.
2. Set devtools Network to **Offline**.
3. Hard-reload.
4. **Expect**: a friendly pixel-art message that the forecast is temporarily unavailable.
5. **Expect**: no blank page, no raw error text, no HTTP status code, and **no invented weather
   values**.

### V5 — Loading state (FR-010)

1. Clear `localStorage` as in V4.
2. Set devtools Network throttling to **Slow 3G**.
3. Reload.
4. **Expect**: a pixel-art loading indication appears immediately and is replaced by the forecast
   — never an empty or half-broken page.

### V6 — Caching and freshness (FR-013, SC-006 · Constitution IV)

1. Load the page, then open devtools → Network and reload within 30 minutes.
2. **Expect**: no request to `api.open-meteo.com` — the fresh cache is served.
3. In devtools, edit the cache entry's `expiresAt` to a past timestamp and reload.
4. **Expect**: a fresh API request and an updated "last updated" stamp.

### V7 — Stale fallback (data-model state machine)

1. Load the page successfully so a cache entry exists.
2. Edit `expiresAt` to the past, then set Network to **Offline**.
3. Reload.
4. **Expect**: the cached forecast still renders, with a visible notice of its age — not the
   error state.

### V8 — Partial and unknown data (FR-011 · partial-data edge case)

Use a fixture rather than waiting for the provider to misbehave:

```js
// Temporary, in main.js — revert after checking
import { normalizeForecast } from './weather-api.js';
const raw = {
  daily: {
    time: ['2026-07-31', '2026-08-01', '2026-08-02'],   // only 3 days
    weather_code: [0, 999, 71],                          // 999 is unmapped
    temperature_2m_max: [39.3, null, -4.2],              // a null and a negative
    temperature_2m_min: [26.2, 27.0, -11.5]
  }
};
console.log(normalizeForecast(raw, Date.now()));
```

**Expect**: 7 days total — 3 real plus 4 marked unavailable; day 2 shows the `unknown` fallback
sprite with an accurate label; `null` renders as `–`; `-4.2` renders as `-4°` without breaking the
card.

### V9 — Storage disabled

1. Open the site in a private window with storage blocked, or stub `localStorage.setItem` to throw.
2. **Expect**: the page works normally, fetching every load. No error is shown to the visitor.

---

## Constitution spot-check

Before calling the feature done:

- [ ] `public/` contains only static files — no server code (Principle II)
- [ ] No IaC, deploy scripts, or cloud SDKs anywhere in the repo (Principle III)
- [ ] `package.json` still has zero dependencies (Principles IV, V)
- [ ] The site loads with no third-party requests except `api.open-meteo.com` (Principle IV)
- [ ] `python3 -m http.server --directory public` is genuinely all that is needed to run it
