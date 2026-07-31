# Internal Contract: Module Boundaries (002 delta)

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md)

**Amends** the [001 internal contract](../../001-tata-weather-forecast/contracts/internal-modules.md).
Signatures listed there and not repeated here are unchanged. The pure/impure seam is preserved:
`selection.js` and `format.js` stay pure and carry the testable logic; `render.js` and `main.js`
stay thin.

---

## 1. `selection.js` — pure *(new module)*

```js
/**
 * The date that should be selected, given the days on offer and the previously
 * selected date.
 *
 * @param {Array<{date: string}>} days
 * @param {string | null} [previousDate]
 * @returns {string | null} a date present in `days`, or null when `days` is empty
 */
export function resolveSelectedDate(days, previousDate)
```

**Guarantees**: total function — never throws, for any input including `null`, `undefined`,
non-arrays, and days lacking a `date`. The returned value is always either `null` or a date string
that exists in `days`; it never returns a date that is not on offer.

**Rules** (mirroring data-model §3, one test per row):

| Input | Result |
|---|---|
| `previousDate` is absent/`null` | `days[0].date` — FR-004 |
| `previousDate` matches a day | `previousDate` unchanged — FR-015 |
| `previousDate` matches no day | `days[0].date` — day-rollover fallback |
| `days` is empty or not an array | `null` |

Note the function is intentionally indifferent to `isAvailable`: a day with no data is still
selectable (FR-011), so it is a valid selection target.

---

## 2. `format.js` — pure *(6 additions)*

```js
/** "60%" for 60; "0%" for 0; "–" for null/undefined/NaN. */
export function percentLabel(value)

/** "2.4 mm" for 2.4; "0 mm" for 0; "–" for null/undefined/NaN. */
export function precipitationLabel(mm)

/** "14 km/h" for 13.7; "–" for null/undefined/NaN. */
export function windSpeedLabel(kmh)

/** "SE" for 150; "N" for 0 and for 360; "–" for null/undefined/NaN. */
export function windDirectionLabel(degrees)

/** "6.7" for 6.7; "0" for 0; "–" for null/undefined/NaN. Unitless by design. */
export function uvIndexLabel(value)

/** "05:22" for "2026-07-31T05:22"; "–" for anything not YYYY-MM-DDTHH:MM. */
export function clockLabel(isoLocalDateTime)
```

**Guarantees**: every one is total — no input throws, and every unusable input yields the existing
`NO_VALUE` (`–`) constant. `0` is never treated as missing: `percentLabel(0)` is `"0%"`, not `"–"`
(FR-012, data-model §1).

`windDirectionLabel` uses the 8-point compass via `Math.round(degrees / 45) % 8` (research R4);
`clockLabel` slices rather than parses, so it never re-interprets the time in the visitor's
timezone (research R5).

---

## 3. `weather-api.js` — impure *(extended)*

```js
/** Unchanged signature. `daily=` now carries 12 fields. */
export const FORECAST_URL

/** Unchanged signature; each returned day now carries a `detail` object. */
export function normalizeForecast(rawJson, fetchedAtMs)
```

**Added guarantee**: every returned day has a `detail` object with all nine keys present. Values
are `null` where absent or non-finite; placeholder days get all-null detail. `detail` itself is
never `null` or `undefined` (data-model §2), so no consumer needs to guard it.

**Unchanged**: the throw conditions. Missing detail fields never fail the request — only the
existing envelope failures do.

---

## 4. `render.js` — impure *(extended)*

```js
/**
 * Builds the bar and an empty detail region. Day cards are <button> elements.
 * Called once per data load — NOT on selection.
 * @returns {{ detailEl: HTMLElement }} the region renderDetail writes into
 */
export function renderForecast(rootEl, forecastSet, { isStale, selectedDate } = {})

/**
 * Replaces the detail region's contents for one day and updates aria-current
 * on the day controls. Called on every selection. Rebuilds nothing else.
 */
export function renderDetail(detailEl, day, barEl)
```

**DOM order** inside the root, fixed so FR-002 has one implementation:

```text
[stale notice, when present]
<ul class="forecast">      the seven day controls
<section> detail region     directly after the list (FR-002)
<p class="freshness">       stays last on the page
```

**Contract**: `renderDetail` MUST NOT touch the day buttons beyond their `aria-current` and
selected-state class. Rebuilding or replacing a button would drop keyboard focus and break FR-013
(research R2).

The detail region's `aria-live="polite"` MUST be applied only after the initial render has
populated it. Applying it to an empty region that is then filled announces the whole table on page
load, which FR-004's no-interaction requirement does not want.

Each day button carries `data-date` so `main.js` can resolve a click to a date without an index
lookup. The detail region is `aria-live="polite"` (FR-014). All text is set via `textContent`,
never `innerHTML` — unchanged from 001.

---

## 5. `main.js` — impure *(extended)*

Holds the current selection in a local variable and owns the event listener. Gains no logic of its
own: it calls `resolveSelectedDate` for every selection decision and `renderDetail` to apply it.

A **single delegated listener** on the bar handles all seven buttons rather than seven listeners.
Scroll-into-view (FR-020) fires only from this listener — never from the initial render, so page
load does not scroll (research R7).

---

## 6. `cache.js` — impure *(two constants)*

```js
export const CACHE_KEY = 'tata-weather-forecast-v2';  // was -v1
export const SCHEMA_VERSION = 2;                      // was 1
```

No logic change. The existing version check discards v1 entries so they refetch with detail
(research R6).

---

## Test surface

| Module | Tested | Why |
|---|---|---|
| `selection.js` | **Yes — new** | Four branches incl. rollover fallback |
| `format.js` | **Yes — extended** | Six new formatters, `0`-vs-`null` boundary each |
| `weather-api.js` | **Yes — extended** | Detail extraction, null fields, placeholder days |
| `cache.js` | Existing tests updated | Version constant assertions |
| `render.js`, `main.js` | No | Logic-free by contract — the 001 rationale for skipping jsdom still holds |
