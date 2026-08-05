# Internal Contract: module signature delta

**Feature**: 005-yesterday-comparison | **Date**: 2026-08-05

Only what changes. Everything not listed keeps its 001/002/003/004 contract unchanged.

**No module is added.** Four are extended.

---

## `public/scripts/current.js` — EXTENDED (pure)

Imports nothing. Touches no DOM. Never throws. Existing exports (`STALE_AFTER_MS`, `observationAgeMs`,
`isObservationStale`, `spriteForCurrent`) are unchanged.

```js
/**
 * How now compares with the same clock hour yesterday.
 *
 * Magnitude and direction are separated deliberately: a signed round would make
 * the just-under-half-a-degree-colder case depend on `Math.round(-0.5) === -0`,
 * which stringifies as "0" and would produce "0° colder" — the one sentence
 * FR-004 exists to prevent.
 *
 * Rounds the difference, never the operands: 39.4 and 38.6 both display as 39°
 * but differ by 0.8, which is a whole degree (SC-003).
 *
 * @param {unknown} current a CurrentConditions, or anything
 * @returns {{direction: 'warmer'|'colder'|'same', degrees: number} | null}
 *   null when either temperature is unusable. `degrees` is a non-negative
 *   integer, and is 0 if and only if `direction` is 'same'.
 */
export function temperatureComparison(current);
```

**Total function.** Any input yields a comparison or `null`; nothing throws, nothing returns
`undefined`. `null` is the render-nothing signal (FR-005).

---

## `public/scripts/format.js` — EXTENDED (pure)

```js
/**
 * The panel's comparison sentence.
 *
 * Says nothing about provenance — not "measured", not "observed". The previous
 * day's value is the pinned model's hindcast, not a measurement (FR-020, R2).
 *
 * @param {unknown} comparison from temperatureComparison
 * @returns {string | null} null passes straight through, so the caller has one
 *   absence check rather than two
 */
export function comparisonLabel(comparison);
```

Exactly three outputs:

| Input | Output |
|---|---|
| `{direction: 'warmer', degrees: 3}` | `'3° warmer than at this time yesterday'` |
| `{direction: 'colder', degrees: 3}` | `'3° colder than at this time yesterday'` |
| `{direction: 'same', degrees: 0}` | `'About the same as at this time yesterday'` |
| `null`, or anything malformed | `null` |

**"at this time yesterday", not "than yesterday"**: FR-003 requires the baseline be unmistakable. "3°
colder than yesterday" reads as a comparison against the day as a whole — its high, or its general
character — which is a different and unsupported claim.

**No `NO_VALUE` fallback.** Every other formatter in this file returns `'–'` for an unusable input,
because every other formatter fills a labelled cell that must not collapse. This one returns `null`,
because its absence removes an element rather than emptying it (FR-005: no placeholder, no dash, no gap).
It is the first formatter in the file that may return `null`, and that is the reason.

---

## `public/scripts/weather-api.js` — EXTENDED

```js
export const FORECAST_URL = /* … + '&past_days=1' */;
```

`normalizeForecast(rawJson, fetchedAtMs)` keeps its signature and its contract — pure, throws only the
existing failure for an unusable payload — with two behaviour changes:

1. **The seven-day window is anchored on the provider's current date**, resolved `current.time` →
   `fetchedAtMs + utc_offset_seconds` → `daily.time[0]` (data-model §5). Output for a payload without
   `past_days` is byte-identical to today's.
2. **`CurrentConditions` gains `previousTemperature`** — `number | null`, the previous day's temperature
   at the floored current hour minus one day (data-model §3).

Internal helper, not exported:

```js
/** @returns {number | null} — no neighbouring hour, no aggregate, no interpolation (FR-007) */
function previousDayTemperature(hourly, currentTime);
```

---

## `public/scripts/cache.js` — TWO CONSTANTS

```js
export const CACHE_KEY = 'tata-weather-forecast-v6';   // was …-v5
export const SCHEMA_VERSION = 6;                       // was 5
```

Both together. A v5 record has a `CurrentConditions` with no `previousTemperature`; serving it would
render a panel that never shows the line, indistinguishable from "yesterday was unavailable", for up to
the full TTL (FR-018).

---

## `public/scripts/render.js` — EXTENDED

`renderCurrent(currentEl, current, ageMs)` keeps its signature. Inside, after the hero temperature:

- Compute `comparisonLabel(temperatureComparison(current))`.
- `null` → append nothing. **No element, not an empty one** — FR-005 forbids a reserved gap, so an
  element with empty text is a defect, not a neutral choice.
- Otherwise append one element carrying the sentence as `textContent`.

No new focus stop (FR-015). No `aria-live` — the line changes only when the page reloads its data, and
announcing it on load would interrupt the panel's own heading. It is inside the region already labelled
by `CURRENT_HEADING_ID`, so a screen reader reaches it as part of the panel (FR-014).

---

## `public/scripts/main.js` — UNCHANGED

`renderCurrent` already receives the whole `CurrentConditions`, and the baseline rides on it. Nothing in
the orchestration path knows this feature exists.

---

## Test surface

| File | Adds |
|---|---|
| `tests/current.test.js` | `temperatureComparison`: warmer, colder, same, the rounding-last cases, `-0.5`, null temperature, null baseline, malformed input |
| `tests/format.test.js` | `comparisonLabel`: the three sentences, `null` passthrough, malformed shapes |
| `tests/weather-api.test.js` | Re-anchoring across all three resolution steps; a `past_days`-shaped payload still yields seven days starting today; `previousTemperature` extraction, missing hour, plausibility bound |
| `tests/cache.test.js` | A v5 record is rejected |

All four are pure-module tests under plain `node --test`. No DOM shim, no network, unchanged from the
project's existing testing posture.
