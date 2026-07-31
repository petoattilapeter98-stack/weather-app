# Quickstart & Validation: Selected-Day Detailed Forecast

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

How to run the feature and prove it works. Shapes and signatures live in
[data-model.md](./data-model.md) and [contracts/](./contracts/) — not repeated here.

## Prerequisites

- Python 3 (present in this dev container) — for the local static server
- Node.js 18+ — for `node --test`
- A working internet connection for the live checks (the offline checks need it *disabled*)

## Run

```bash
npm run serve
```

Open <http://localhost:8000>. In a Codespace, use the **Ports** tab to open the forwarded
port-8000 URL rather than `localhost`.

## Test

```bash
npm test
```

Expect green across `selection.test.js` (new), plus the extended `format`, `weather-api`, and
`cache` suites.

---

## Validation scenarios

Clear `localStorage` between runs where noted — `localStorage.clear()` in the console, then reload.

### V1 — Detail appears without interaction (FR-004, US1)

1. Load the page with a working connection.
2. **Expect**: the forecast bar renders, today is visibly marked as selected, and a detail table is
   already visible below the bar — no click needed.
3. **Expect**: the table names today's weekday and date (FR-006), and shows exactly nine labelled
   rows (FR-007) each with a unit (FR-008).

### V2 — Selecting a day switches the table (US2)

1. Click each of the seven days in turn.
2. **Expect**: the table's heading and all nine values change to match; no value from the previous
   day lingers.
3. **Expect**: the table's heading names the same weekday and date as the day marked selected in
   the bar — for every one of the seven (SC-004).
4. **Expect**: the selected day is visually distinguished in the bar, and only one day at a time
   (FR-003, FR-005).
5. Click the already-selected day again. **Expect**: it stays selected, table unchanged (no
   toggle-off).

### V2b — Selection is measurably instant (SC-002)

1. Open DevTools → Performance, start recording, click through several days, stop.
2. **Expect**: each click-to-paint cycle completes in **under 100 ms**, with no network entry
   between the click and the repaint.
3. A quicker spot check without the profiler — run in the console, then click a day:

   ```js
   const el = document.querySelector('[data-detail-region]'); // adjust to the real selector
   new PerformanceObserver(l => l.getEntries().forEach(e => console.log(e.duration)))
     .observe({ entryTypes: ['event'] });
   ```

4. **Expect**: no loading state, spinner, or flash of empty table appears at any point. If one
   does, something is refetching — cross-check against V3.

### V3 — No extra network requests (FR-010, SC-003)

1. Open DevTools → Network, filter to `api.open-meteo.com`, then reload.
2. **Expect**: exactly **one** request.
3. Select all seven days in turn.
4. **Expect**: still exactly one request — the count does not move. This is the Constitution IV
   check; a second request here is a failure, not a nuisance.

### V4 — Keyboard only (FR-013, FR-014, US3)

1. Put the mouse away. Press `Tab` repeatedly from the top of the page.
2. **Expect**: each of the seven days receives focus in order, with a clearly visible focus ring.
3. Press `Enter` or `Space` on a focused day.
4. **Expect**: it becomes selected and the table updates — **and focus stays on the button you just
   activated**. Focus jumping to the top of the page is the specific regression research R2 exists
   to prevent.
5. With a screen reader: **expect** the selected day to announce as current, and the new detail to
   be announced when it replaces the old.

### V5 — Narrow screen and scroll-into-view (FR-016, FR-020)

1. DevTools device toolbar at 320px wide. Reload.
2. **Expect**: the page does **not** scroll on load — the masthead stays in view (research R7).
3. **Expect**: the seven days stack vertically and the table is readable with no horizontal page
   scrolling.
4. Tap a day near the bottom of the stack whose table is off-screen.
5. **Expect**: the table is brought smoothly into view.
6. Enable "Emulate `prefers-reduced-motion`" and repeat. **Expect**: the table appears instantly,
   no animation.
7. Widen to desktop and select days. **Expect**: no page movement at all — both bar and table are
   already visible, so `block: 'nearest'` is a no-op.

### V6 — A day with no data stays selectable (FR-011)

Placeholder days are rare in live data; force one by stubbing a short payload in
`normalizeForecast`, or temporarily drop a date from `daily.time` in a fixture test.

1. Select the placeholder day — by mouse **and** by keyboard.
2. **Expect**: it is focusable and selectable like any other day, not skipped or inert.
3. **Expect**: the table area shows a clear "not available" message — no zeros, no dashes posing as
   data, no fabricated values.

### V7 — Missing single values (FR-012)

1. In a fixture, set one detail field (e.g. `uv_index_max`) to `null` for one day.
2. **Expect**: that row is still present and labelled, showing `–`.
3. **Expect**: the other eight rows show real values. The row is never dropped and never shows `0`.
4. Separately confirm a genuine `0` renders as data: a day with `precipitation_sum: 0` must read
   `0 mm`, **not** `–`. Conflating the two is the most likely bug in this feature.

### V8 — Cache version bump (FR-010, research R6)

1. Load the page once on the **old** build so a v1 cache entry exists (or hand-write one under key
   `tata-weather-forecast-v1`).
2. Load the new build.
3. **Expect**: the stale v1 entry is ignored, a fresh fetch happens, and the detail table shows real
   values — not nine dashes.
4. Reload within 30 minutes. **Expect**: no network request (cache hit under
   `tata-weather-forecast-v2`), and the detail table still populated from cache.

### V9 — Selection survives a refresh (FR-015)

1. Select a day other than today.
2. Trigger a data refresh without a full page reload.
3. **Expect**: the same day stays selected and its values update in place.
4. Simulate the day rolling over so the selected date is no longer in the set.
5. **Expect**: selection falls back to the new current day — never to a day that is not on offer.

### V10 — Forecast unavailable (FR-011, edge case)

1. Clear `localStorage`, go offline, reload.
2. **Expect**: the existing unavailable-forecast message alone. No forecast bar, no detail table, no
   empty table frame.

---

## Constitution checks

- [ ] `public/` still contains only static files — no server code (Principle II)
- [ ] No new runtime dependencies; `package.json` still has no `dependencies` block (Principle V)
- [ ] No build step introduced — the site still runs from `python3 -m http.server --directory public`
- [ ] V3 passes: selecting days adds zero API requests (Principle IV)
- [ ] No infra, IaC, or deployment config touched (Principle III)
