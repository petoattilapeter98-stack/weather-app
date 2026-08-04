# Internal Contract: Module Signature Delta

**Feature**: `003-hourly-forecast-detail` | **Date**: 2026-08-03

What each module must expose after this feature, and what it must not do. Only deltas from the 002
contract are listed; everything unmentioned is unchanged.

The pure/impure seam established in 001 holds: `hours.js` joins `format.js`, `weather-codes.js`, and
`selection.js` on the pure side, and is the only new module.

---

## `hours.js` — **NEW**, pure

Imports nothing. Touches no DOM. Never throws. All three functions are total.

```js
export function hoursForDay(day)                                   // → HourlyForecast[]
export function currentHourLabel(nowMs, utcOffsetSeconds)          // → 'HH:MM' | null
export function resolveChosenHour(hours, previousLabel, fallback)  // → 'HH:MM' | null
```

**Must**:

- `resolveChosenHour` returns either `null` or a label genuinely present in `hours` — never a label
  that is not on offer. This is what stops a stale hour surviving a day switch or a data refresh.
- `currentHourLabel` returns `null` for a non-finite offset, so the current-hour marking degrades to
  *unmarked* rather than to the visitor's own timezone.
- Nearest-hour matching breaks ties toward the **earlier** hour, so the rule is deterministic.

**Must not**: read `Date.now()` internally (it is passed in, so tests are not clock-dependent), or
import from any other module.

Full resolution order in data-model §4.

---

## `weather-api.js` — extended

```js
export const FORECAST_URL   // + hourly= with nine fields (contract: open-meteo-hourly-fields.md)
export function normalizeForecast(rawJson, fetchedAtMs)  // signature unchanged
```

**Must**:

- Attach `hours` to every day, grouped by the `YYYY-MM-DD` prefix of `hourly.time` — never by
  slicing fixed 24-hour windows (research R3).
- Echo `utc_offset_seconds` onto the `ForecastSet` as `utcOffsetSeconds`, or `null`.
- Reduce each `time` to `HH:MM` by **slicing**, never by constructing a `Date`.
- Give every day an `hours` array. Missing `hourly`, an unusable `hourly`, and a placeholder day all
  yield `[]` — never `undefined`, so no consumer needs an existence guard.
- Normalise each hourly field independently via the existing `numberOrNull`, preserving `0`.

**Must not**: throw when `hourly` is absent or malformed. A payload with usable `daily` and unusable
`hourly` is a **success** that yields seven days with empty `hours` (FR-017). Only `daily` problems
fail the request, exactly as today.

---

## `cache.js` — two constants

```js
export const CACHE_KEY = 'tata-weather-forecast-v4'  // was -v3; bumped by research R9
export const SCHEMA_VERSION = 4
```

**Must not** gain migration code. Discard-and-refetch is the mechanism (data-model §5).

---

## `render.js` — extended

```js
export function renderForecast(rootEl, forecastSet, options)  // → { detailEl, hoursEl, hourDetailEl }
export function renderDetail(detailEl, day, barEl)            // unchanged
export function renderHours(hoursEl, day, chosenLabel, nowLabel)   // NEW
export function renderHourDetail(hourDetailEl, day, hour)          // NEW
```

`renderForecast` now returns a small object rather than the bare detail element. This is a breaking
change to one caller (`main.js`) and is preferred over three separate DOM lookups.

**DOM order** (fixed): notice → bar → daily detail → skip link → hourly strip → hour panel →
freshness.

**`renderHours` must**:

- Build one `<button>` per entry in `day.hours`, in order, each carrying `data-hour="HH:MM"`.
- Render exactly the four FR-003 values per tile: hour, sprite, temperature, precipitation chance.
- Mark past hours (`day.isToday` and label < `nowLabel`) with a class only — they stay enabled and
  focusable (FR-012).
- Render the skip link (FR-018a) and the unavailable message when `day.hours` is empty (FR-017).
- Scroll the chosen tile into view by setting the **container's** `scrollLeft` (research R7).

**`renderHours` must not**: be called when only the chosen hour changed. Rebuilding the strip there
would destroy the tile the visitor just activated and violate FR-013.

**`renderHourDetail` must**:

- Write the nine FR-007 values as a `<dl>` of label/value pairs, plus a heading naming the hour and
  its day (FR-008).
- Move the chosen-tile marking via a `markChosenHour` helper that toggles class and `aria-current`
  on existing tiles — never rebuilds them (research R8).
- Attach `aria-live="polite"` only *after* the panel first holds content, so the initial render is
  not announced (FR-019).
- Carry `tabindex="-1"` and the id the skip link targets.

**`renderHourDetail` must not**: touch the bar, the daily table, the strip's contents, or any
scroll position.

**And must not change the panel's height between hours.** The panel needs a CSS `min-height` sized
to its nine rows at worst-case wrap. Without it, a long condition string wrapping where a short one
did not changes the document height, and a visitor scrolled near the bottom has their scroll
position clamped — the page moves with no scroll call made (research R7a). This is a CSS
requirement, not a JavaScript one, and it is the second half of FR-013.

**Both must not**: use `innerHTML`. `textContent` only, as throughout.

---

## `format.js` — **unchanged**

No new formatters. All nine hourly values reuse existing ones (research R5). Listed here explicitly
because "no change" is the notable outcome.

---

## `main.js` — extended

Holds `chosenHour` alongside `selectedDate`. Still orchestration only: every decision goes through
`resolveChosenHour`, never through inline branching.

**Must**:

- Use one delegated listener for hour tiles, matching `button[data-hour]`, alongside the existing
  `button[data-date]` one. The two selectors must not overlap.
- On **day selection**: resolve the day, render the daily table, rebuild the strip, resolve the hour
  carrying `chosenHour` forward, render the hour panel.
- On **hour choice**: render the hour panel and move the tile marking. Nothing else, and no scroll.
- On **data refresh**: pass the existing `chosenHour` into `resolveChosenHour` so it survives
  (FR-020).

**Must not**: issue any network request on a day or hour interaction (FR-014).

---

## Test surface

| File | Change |
|---|---|
| `tests/hours.test.js` | **NEW** — carry-over, nearest-hour fallback and tie-breaking, empty-hours, non-finite offset, current-hour derivation |
| `tests/weather-api.test.js` | extend — grouping by date prefix, missing `hourly`, short and gappy arrays, `0`-vs-`null`, offset echo |
| `tests/cache.test.js` | extend — v3 constants, v2 entry rejected |
| `tests/format.test.js` | unchanged |
| `tests/weather-codes.test.js` | unchanged |

`render.js` and `main.js` stay untested by `node --test`, as they are DOM-bound; they are covered by
the `quickstart.md` scenarios instead. This is the existing project boundary, not a new exception.
