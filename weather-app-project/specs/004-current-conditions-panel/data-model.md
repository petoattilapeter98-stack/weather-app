# Phase 1 Data Model: Current Conditions Panel

**Feature**: 004-current-conditions-panel | **Date**: 2026-08-04

All shapes below are plain JSON-serialisable objects — they cross the `localStorage` boundary, so no
class instances, no `Map`, no `undefined` as a stored value.

---

## §1 — `CurrentConditions`

Produced by `normalizeForecast`, consumed by `render.js` and `current.js`. Represents what the
weather is doing at one moment at the fixed location.

```js
{
  time: '2026-08-04T16:00', // string | null — ISO local datetime, provider's frame, no offset suffix
  condition: {              // always present; never null
    category: 'clear',
    label: 'Clear sky',
    spriteId: 'weather-clear'
  },
  isDay: true,              // boolean | null — null when the source omitted is_day
  temperature: 40.2,        // number | null — °C
  apparent: 38.5,           // number | null — °C
  windSpeed: 9.2,           // number | null — km/h
  windDirection: 159,       // number | null — degrees
  precipitation: 0,         // number | null — mm
  humidity: 13              // number | null — %
}
```

### Field rules

| Field | Rule |
|---|---|
| `time` | `clockOrNull` — the existing `ISO_LOCAL_DATETIME` guard in `weather-api.js`, kept as the **full** datetime rather than sliced to `HH:MM`. §2 explains why. |
| `condition` | `conditionFromCode(current.weather_code)`. Total function: any input yields a valid condition, so this is never null and the sprite reference can never break. |
| `isDay` | `1` → `true`, `0` → `false`, anything else → `null`. Three states, not two: "it is night" and "the source did not say" drive different behaviour (FR-015). |
| every numeric field | `numberOrNull` — a genuine `0` is preserved as `0`, not collapsed to null. Calm wind, dry ground, and 0 °C are measurements. |

**The `0`-versus-`null` distinction is the single most important rule in this file**, and it is the
same discipline `detailFrom` and `hourlyFrom` already hold to. `0` renders as `0 km/h` / `0 mm` /
`0°`; `null` renders as `–`. Collapsing them tells the visitor we know nothing when in fact we know
it is calm and dry.

### Why `time` keeps its date part

Every other time value in this codebase is sliced to `HH:MM` at the normaliser (`sunrise`, `sunset`,
the hourly labels). This one is not, and deliberately:

- **Display** needs only `HH:MM`, and `clockLabel` slices it at render time — it accepts both forms
  (`format.js:233`).
- **The age calculation** (§3) needs the date. An observation stamped `23:50` read at `00:05` the
  next day is 15 minutes old, not 23 hours and 45 minutes old. Slicing at the normaliser would
  destroy the information needed to get midnight right, and the bug would be invisible except in the
  ten minutes either side of it.

---

## §2 — `ForecastSet` *(existing, extended)*

```js
{
  location: 'Tata, Hungary',
  sourceName: 'Open-Meteo',
  fetchedAt: 1785600000000,
  utcOffsetSeconds: 7200,
  current: { /* §1 */ } || null,   // NEW
  days: [ /* 7 × DailyForecast, unchanged */ ]
}
```

`current` is **optional throughout**. A payload with usable `daily` and unusable `current` is a
success, not a failure — the same rule `hourly` already follows (`weather-api.js:295`). When it is
`null` the page renders exactly as it does today (FR-010, research R10).

`utcOffsetSeconds` already exists, added by 003 for `currentHourLabel`. This feature is its second
consumer, and it is what makes the age calculation possible at all (§3).

---

## §3 — Age and staleness

`current.time` carries **no offset suffix**, because `timezone=Europe/Budapest` makes the provider
shift its times into that fixed offset and drop the marker. Constructing a `Date` from it therefore
re-interprets it in the *visitor's* timezone. A visitor in Tokyo would see every reading as seven
hours stale; a visitor in London, one hour into the future.

The age must be computed by converting the observation back to a real instant using the offset the
provider itself reported:

```text
observationMs = Date.parse(`${time}Z`) - utcOffsetSeconds * 1000
ageMs         = nowMs - observationMs
```

Appending `Z` parses the wall-clock reading as if it were UTC; subtracting the offset undoes the
shift the provider applied. This is the same manoeuvre `currentHourLabel` performs in the opposite
direction (`hours.js:65`).

**Rules**:

- Any unusable input — `time` null, offset null, unparseable — yields `null`, meaning "age unknown".
- A **negative** age (observation in the future, from clock skew or a clock-change boundary) is
  clamped to `0`. `lastUpdatedLabel` already sets this precedent (`format.js:129`): a skewed client
  clock should read as fresh, never as a negative duration.
- `null` age is **not** stale. An unknown age must not trigger FR-011's notice, which would fire the
  warning on every reading whose timestamp the source omitted — precisely when there is no evidence
  the data is old.

**Threshold**: 30 minutes (spec Assumptions, as amended; research R2). It lives in `current.js` as a
single exported constant, deliberately *not* next to `TTL_MS` in `cache.js` — retention and freshness
are different numbers answering different questions, and colocating them invites a future edit that
silently ties them together.

---

## §4 — Sprite selection

```text
spriteForCurrent(condition, isDay):
  isDay === false  and  category ∈ {clear, partly-cloudy}  →  `${spriteId}-night`
  otherwise                                                →  spriteId
```

Note the test is `isDay === false`, not `!isDay`. `null` — the source said nothing — must fall to the
daytime sprite (FR-015), and `!null` is `true`, which would silently give every daylight-signal-less
reading a night sprite.

Only two categories have a night variant. `cloudy`, `fog`, `rain`, `snow`, `thunderstorm` and
`unknown` read identically after dark and reuse their existing sprites (research R5).

`weather-codes.js` is **not modified**. Its mapping is shared with the forecast bar, the daily detail
and the hourly strip, all of which must keep daytime sprites. The night substitution is a property of
this panel alone and is applied on top of the shared condition.

### New sprites

Two `<symbol>` definitions added to the inline `<svg class="sprite-defs">` block in `index.html`:

| id | Content |
|---|---|
| `weather-clear-night` | Crescent moon, grid-aligned `<rect>` blocks on the 16×16 viewBox |
| `weather-partly-cloudy-night` | Crescent moon behind the existing cloud form |

Authored as source in the established idiom (VS-003, DC-002), reusing the existing palette classes so
they recolour with the theme. `s-sun` is the wrong class for a moon: a new `s-moon` class is added to
`theme.css` rather than borrowing the sun's colour.

---

## §5 — Cache

| Constant | Was | Becomes |
|---|---|---|
| `CACHE_KEY` | `tata-weather-forecast-v4` | `tata-weather-forecast-v5` |
| `SCHEMA_VERSION` | `4` | `5` |
| `TTL_MS` | 30 min | **unchanged** |

The stored shape gains `current`. A v4 entry read by v5 code would render a page with no panel for up
to a full retention period. The bump is the migration (`cache.js:66`); no migration code is written.

The existing `readEntry` validation is **not** extended to require `current`. It checks
`days.length === 7` and stops there, and it must stay that way: a valid entry whose `current` is
`null` is exactly what an upstream outage produces, and rejecting it would throw away a perfectly good
seven-day forecast over a missing panel.

---

## §6 — Module boundaries

| Module | Role | Change |
|---|---|---|
| `weather-api.js` | Fetch + normalise | `current=` on the URL; `currentFrom()`; `current` on the set |
| `current.js` | **NEW** — pure: age, staleness, sprite choice | — |
| `weather-codes.js` | WMO code → condition | **unchanged** |
| `format.js` | Value → display string | **unchanged** (research R7) |
| `render.js` | DOM, logic-free | `renderCurrent()`; a fourth region from `renderForecast` |
| `main.js` | Orchestration only | one call in `show()` |
| `cache.js` | Saved copy | two constants |
| `hours.js`, `selection.js` | Hour / day selection | **unchanged** |

`current.js` imports nothing, touches no DOM, and never throws — the same contract as `format.js`,
`weather-codes.js`, `selection.js` and `hours.js`. It sits on the pure side of the seam and is where
this feature's tests live.

---

## §7 — Render order

`renderForecast` builds `#forecast-root`. The panel is inserted as the **second** child:

```text
stale-fetch notice (existing, conditional)
current-conditions panel          ← NEW, FR-001
7-day forecast bar
daily detail region
skip link
hourly strip region
hour detail panel
freshness stamp
```

The masthead sits outside `#forecast-root`, so "between the masthead and the bar" resolves to the top
of the root. The existing saved-copy notice stays above it: it is a statement about the whole page,
not about the panel.

**Both staleness messages can appear at once, and that is correct.** The notice says the provider
could not be reached; FR-011's line says this reading is old. They are different facts with different
causes — a fresh fetch can still return a 40-minute-old observation, and a saved copy can be minutes
old. Neither implies the other, so neither suppresses the other.

`renderForecast` returns a fourth region alongside `detailEl`, `hoursEl` and `hourDetailEl`. The panel
is rendered once per data load and never on selection — it does not depend on the selected day or
hour, so no click path touches it.

---

## §8 — Accessibility

- The panel is a `<section>` with an accessible name identifying it as current conditions for Tata,
  distinct from the forecast (FR-016).
- Values are a `<dl>` of label/value pairs, matching the daily and hourly detail (FR-016).
- The hero temperature carries a screen-reader label so it is not announced as a bare number, the
  same treatment `renderDay` gives its highs and lows (`render.js:106`).
- **No `aria-live`.** The daily and hourly panels use it because they change in response to visitor
  input; this panel changes only on a data load, which happens once. A live region here would
  announce the panel over the page load — the exact problem the deferred-live trick at
  `render.js:303` exists to avoid.
- **No controls, no focus stops** (FR-017). The sprite is `aria-hidden`, as every sprite on the page
  already is: the condition is present as adjacent text and announcing both would repeat it.
