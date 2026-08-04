# Internal Contract: module signature delta

**Feature**: 004-current-conditions-panel | **Date**: 2026-08-04

Only what changes. Everything not listed keeps its 001/002/003 contract unchanged.

---

## `public/scripts/current.js` — NEW (pure)

Imports nothing. Touches no DOM. Never throws. Same contract as `format.js`, `weather-codes.js`,
`selection.js` and `hours.js`.

```js
/** FR-011 threshold. 30 minutes — see research R2. Deliberately not TTL_MS. */
export const STALE_AFTER_MS = 30 * 60 * 1000;

/**
 * Age of an observation, in ms, computed in the provider's frame.
 * @param {unknown} observationTime  ISO local datetime, no offset suffix
 * @param {unknown} utcOffsetSeconds the offset the provider reported
 * @param {number}  [nowMs]
 * @returns {number | null} clamped at 0; null when any input is unusable
 */
export function observationAgeMs(observationTime, utcOffsetSeconds, nowMs = Date.now());

/**
 * Is the observation old enough to warrant FR-011's notice?
 * @param {number | null} ageMs
 * @returns {boolean} false when ageMs is null — unknown age is not stale
 */
export function isObservationStale(ageMs);

/**
 * The sprite for the panel, applying the FR-015 night rule.
 * @param {{category: string, spriteId: string}} condition from conditionFromCode
 * @param {boolean | null} isDay
 * @returns {string} a sprite id
 */
export function spriteForCurrent(condition, isDay);
```

**Rules that must hold**

- `observationAgeMs` MUST convert via `utcOffsetSeconds`, never by constructing a `Date` from the
  bare string. Getting this wrong is invisible in Central European Time and wrong by hours everywhere
  else.
- `observationAgeMs` MUST clamp negatives to `0` and MUST handle the midnight boundary — an
  observation at `23:50` read at `00:05` is 15 minutes old.
- `isObservationStale(null)` MUST be `false`. Unknown age is not evidence of staleness.
- `spriteForCurrent` MUST test `isDay === false`, not `!isDay`, so `null` falls to the daytime sprite.
- `spriteForCurrent` MUST return a night variant only for `clear` and `partly-cloudy`.

---

## `public/scripts/weather-api.js` — extended

```js
export const FORECAST_URL = /* ... unchanged ... */ + '&current=weather_code,temperature_2m,…';
```

`normalizeForecast(rawJson, fetchedAtMs)` — return value gains one property:

```js
{ location, sourceName, fetchedAt, utcOffsetSeconds, current, days }
//                                                    ^^^^^^^ CurrentConditions | null
```

**Rules**

- A missing, null, or malformed `current` block MUST yield `current: null` and MUST NOT throw. The
  seven days are unaffected (FR-010, FR-012).
- Per-field normalisation MUST follow `detailFrom`/`hourlyFrom` exactly: `numberOrNull` per field,
  a genuine `0` preserved.
- `current.time` MUST be stored as the **full** ISO local datetime, not sliced to `HH:MM` — the age
  calculation needs the date part (data-model §1).
- MUST NOT read from any other host (DC-001).

---

## `public/scripts/render.js` — extended

```js
/**
 * Replace the panel with the current conditions, or clear it (FR-010).
 * @param {HTMLElement} currentEl the region returned by renderForecast
 * @param {object|null} current   a CurrentConditions, or null
 * @param {number|null} ageMs     from observationAgeMs, for the FR-011 notice
 */
export function renderCurrent(currentEl, current, ageMs);
```

`renderForecast` return value gains a region:

```js
{ currentEl, detailEl, hoursEl, hourDetailEl }
```

**Rules**

- `currentEl` MUST be inserted as the second child of the root — after the saved-copy notice, before
  the forecast bar (data-model §7).
- `renderCurrent` MUST clear the region and render nothing when `current` is null, or when
  `current.temperature` is null (FR-010, research R10).
- Individual null values MUST render as `NO_VALUE` in a labelled row, never omitted (FR-009).
- MUST NOT set `aria-live` on the panel (data-model §8).
- MUST NOT populate any value from `days[…]` (FR-013). The function receives no days and must not be
  given any.
- `render.js` stays logic-free: it renders what it is handed. The age→stale decision belongs to
  `current.js`; the sprite choice belongs to `current.js`. `renderCurrent` receives results, not
  inputs to reason about.

---

## `public/scripts/main.js` — extended

One addition inside `show()`:

```js
({ currentEl, detailEl, hoursEl, hourDetailEl } = renderForecast(root, forecastSet, options));
renderCurrent(currentEl, forecastSet.current,
  observationAgeMs(forecastSet.current?.time, forecastSet.utcOffsetSeconds));
```

**Rules**

- Called from `show()` only — once per data load. MUST NOT be called from either click handler: the
  panel does not depend on the selected day or hour (FR-021).
- MUST NOT introduce a timer, interval, or re-fetch (FR-021).
- `main.js` stays orchestration-only. No age arithmetic, no threshold comparison, no sprite branching
  in this file.

---

## `public/scripts/cache.js` — two constants

```js
export const CACHE_KEY = 'tata-weather-forecast-v5';  // was v4
export const SCHEMA_VERSION = 5;                       // was 4
export const TTL_MS = 30 * 60 * 1000;                  // UNCHANGED
```

`readEntry`'s validation MUST NOT be extended to require `current`. An entry whose `current` is null
is valid and must survive (data-model §5).

---

## `public/index.html` — two sprites

Two `<symbol>` definitions added to the existing inline `<svg class="sprite-defs">` block:
`weather-clear-night`, `weather-partly-cloudy-night`.

**Rules**

- Grid-aligned `<rect>` blocks on the same `0 0 16 16` viewBox as every existing sprite (VS-003).
- Palette classes only, no literal colours, so they recolour with the theme. A new `s-moon` class —
  not `s-sun`.
- Authored as source. No build step, no generated asset (DC-002).
- No existing sprite is modified.

---

## Unchanged, and asserted so

| Module | Why it matters that it does not change |
|---|---|
| `format.js` | All seven displayed values reuse existing formatters (research R7). A new formatter here is a signal something has drifted. |
| `weather-codes.js` | Its mapping is shared with the bar, the daily detail and the hourly strip, which must keep daytime sprites. The night rule lives in `current.js`. |
| `hours.js`, `selection.js` | The panel is independent of day and hour selection. |
| `styles/reset.css` | — |
