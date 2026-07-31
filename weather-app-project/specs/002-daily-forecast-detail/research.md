# Phase 0 Research: Selected-Day Detailed Forecast

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

All unknowns from Technical Context are resolved below. No `NEEDS CLARIFICATION` remains.

---

## R1 — Do all nine FR-007 values exist as *daily* fields in one request?

**Decision**: Yes. Extend the existing `daily=` parameter with nine additional fields. The request
count stays at one.

**Verified live** against the production endpoint on 2026-07-31 (HTTP 200, 1496 bytes, all arrays
length 7):

| FR-007 value | Open-Meteo daily field | Unit returned | Sample (2026-07-31) |
|---|---|---|---|
| Feels-like high | `apparent_temperature_max` | `°C` | `38.0` |
| Feels-like low | `apparent_temperature_min` | `°C` | `23.9` |
| Chance of precipitation | `precipitation_probability_max` | `%` | `0` |
| Precipitation amount | `precipitation_sum` | `mm` | `0.0` |
| Max wind speed | `wind_speed_10m_max` | `km/h` | `13.7` |
| Wind direction | `wind_direction_10m_dominant` | `°` | `150` |
| Max UV index | `uv_index_max` | *(none)* | `6.7` |
| Sunrise | `sunrise` | `iso8601` | `2026-07-31T05:22` |
| Sunset | `sunset` | `iso8601` | `2026-07-31T20:23` |

**Rationale**: This was the one open risk flagged at the end of `/speckit-clarify` — an hourly-only
field would have collided with FR-010's no-extra-request rule and forced a scope question. It did
not materialise. The units returned match the spec's Assumptions exactly (°C, %, mm, km/h), so no
unit conversion is needed anywhere.

**Alternatives considered**: A second request for detail fields — rejected, doubles the API call
count against Constitution IV for no benefit, and would break FR-010.

**Consequence for the request**: `daily=` grows from 3 fields to 12. Response grows roughly 3×
(≈0.5 KB → ≈1.5 KB), which is negligible and still one round trip.

---

## R2 — How does selection update the page without destroying keyboard focus?

**Decision**: Split rendering. `renderForecast` builds the bar and an empty detail region **once**;
selection afterwards calls `renderDetail` which replaces only the detail region's contents and
flips attributes on the day controls. The bar is never rebuilt.

**Rationale**: `render.js` today fully replaces the root's content on every call
(`rootEl.replaceChildren()`). Re-running it on each selection would destroy and recreate the day
the visitor just activated — the browser drops focus to `<body>`, so a keyboard user is thrown back
to the top of the page after every selection. That directly fails FR-013 and FR-014. Updating only
the detail region keeps the activated control alive and focused.

**Alternatives considered**:

- *Full re-render, then restore focus by index* — rejected: needs the focus dance to be correct on
  every path, rebuilds seven SVG sprites per click for nothing, and risks a visible flash.
- *A framework or reactive library* — rejected outright by Constitution V and by the no-build-step
  constraint.

---

## R3 — What ARIA pattern for the seven day controls?

**Decision**: Plain `<button>` elements, one per day, with `aria-current="true"` on the selected
one. The detail region is `aria-live="polite"` so its replacement is announced.

**Rationale**: The exact-fit ARIA pattern is `tablist`/`tab`/`tabpanel`, but it obliges a roving
`tabindex` and full arrow-key/Home/End handling — roughly 25 lines of keyboard state machine plus
its own test surface. Native buttons in natural tab order already satisfy FR-013 ("selectable by
keyboard alone, with a clearly visible focus indicator") with zero keyboard code, and
`aria-current` conveys selection (FR-014). Constitution V is explicit that the plainest thing that
works wins.

Buttons also make FR-011 fall out for free: a day with no data stays a real, focusable button that
announces its state, rather than a `disabled` control that screen readers and keyboard users skip
past with no explanation.

**Trade-off accepted**: seven extra tab stops on the page. On a single-screen, seven-item page this
is proportionate, and it is the behaviour keyboard users expect from a row of buttons.

**Alternatives considered**:

- *`role="tablist"` with roving tabindex* — rejected as above; revisit only if the bar ever grows
  beyond a handful of items.
- *`aria-pressed` instead of `aria-current`* — rejected: `aria-pressed` describes a toggle that can
  be off, but FR-003/FR-004 guarantee exactly one day is always selected.
- *Radio group* — rejected: semantically closer, but styling native radios into pixel-art day cards
  fights the platform for no accessibility gain over `aria-current`.

---

## R4 — Wind direction: degrees to compass label

**Decision**: 8-point compass (`N, NE, E, SE, S, SW, W, NW`), computed as
`Math.round(degrees / 45) % 8`.

**Rationale**: The spec's Assumptions call for a compass label rather than degrees. 8 points keeps
labels to two characters, which suits a fixed-width pixel-art table and stays legible at 320px.
16-point precision (`NNW`, `ESE`) is not meaningful for a daily *dominant* direction that already
averages a whole day.

**Alternatives considered**: 16-point — rejected for label width and false precision. Raw degrees —
rejected by the spec's Assumptions as unreadable for a general audience.

---

## R5 — Sunrise/sunset parsing

**Decision**: Take `slice(11, 16)` of the ISO string to yield `"05:22"`, after validating the
string matches `YYYY-MM-DDTHH:MM`. Anything else formats as `NO_VALUE`.

**Rationale**: Because the request pins `timezone=Europe/Budapest`, the API returns these already
in Tata local time with **no offset suffix** (`2026-07-31T05:22`). Constructing a `Date` from it
would re-interpret it against the visitor's timezone and shift the displayed sunrise by hours for
anyone outside Central European Time — the exact trap `format.js` already documents for calendar
dates. String slicing sidesteps the timezone system entirely, which is correct here precisely
because the server did the conversion.

**Alternatives considered**: `new Date(...).toLocaleTimeString()` — rejected: wrong by hours for
non-CET visitors, and drags in locale-dependent formatting the spec does not want.

---

## R6 — Cache compatibility

**Decision**: Bump `SCHEMA_VERSION` from `1` to `2` and `CACHE_KEY` to `tata-weather-forecast-v2`.
Write no migration code.

**Rationale**: Cached v1 entries hold days with no `detail` object. Read as-is, every returning
visitor would see a detail table of nine dashes for up to 30 minutes — data that exists upstream
but was cached before the feature shipped, which reads as a bug. `cache.js` already documents
version bumping as its migration mechanism: entries failing the version check are discarded and
refetched. One constant change buys correct behaviour with no migration path to maintain.

**Alternatives considered**:

- *Tolerate missing `detail` and show "not available"* — rejected: indistinguishable from a real
  data gap, and it resolves itself only after the TTL expires anyway.
- *Backfill detail on read* — rejected: the data is not there to backfill.

---

## R7 — Scroll-into-view without being obnoxious (FR-020)

**Decision**: `element.scrollIntoView({ block: 'nearest', behavior })` on the detail region, where
`behavior` is `'smooth'` normally and `'auto'` when
`matchMedia('(prefers-reduced-motion: reduce)').matches`. Fire it **only on visitor-initiated
selection**, never on the initial pre-selection from FR-004.

**Rationale**: `block: 'nearest'` is the key detail — it is a no-op when the element is already
fully visible, so desktop visitors (where bar and table are both on screen) never see the page
move, and only the stacked mobile layout below 34rem actually scrolls. That satisfies FR-020's "when
the table is not already visible" without hand-written visibility maths.

Excluding the initial render matters just as much: FR-004 pre-selects today on load, and scrolling
the page on arrival would yank the masthead out of view before the visitor has done anything.

**Alternatives considered**: `IntersectionObserver` to detect visibility first — rejected, `block:
'nearest'` already encodes exactly that behaviour natively. Always scrolling — rejected, hostile on
desktop and on first load.

---

## R8 — Where does selection state live?

**Decision**: A new pure module `selection.js` exporting `resolveSelectedDate(days, previousDate)`.
`main.js` holds the current value in a local variable and passes it through.

**Rationale**: FR-015 is real, testable logic, not orchestration: keep the visitor's chosen date
across a data refresh, but fall back to the current day when that date is no longer in the set (the
day-rollover edge case). `main.js` is documented as "orchestration only — no logic of its own", and
the project's tested seam is its pure modules. A ten-line pure function with a unit test is the
honest home for a rule that has two branches and an edge case.

**Alternatives considered**:

- *Inline it in `main.js`* — rejected: puts branching logic in the one module deliberately kept
  logic-free, and leaves the rollover rule untested.
- *Store selection in `localStorage`* — rejected: the spec's Assumptions and Out of Scope both
  state selection does not survive a reload.

---

## Summary of source changes implied

| Module | Change | Nature |
|---|---|---|
| `weather-api.js` | 9 fields added to `FORECAST_URL`; `normalizeForecast` builds a `detail` object per day | Extend |
| `format.js` | 6 new pure formatters (percentage, precipitation, wind speed, compass, UV, clock time) | Extend |
| `selection.js` | New pure module — `resolveSelectedDate` | **New** |
| `render.js` | Day cards become buttons; `renderDetail` added; detail region built once | Extend |
| `main.js` | Wire click/selection, hold current selection, call `renderDetail` | Extend |
| `cache.js` | `SCHEMA_VERSION` → 2, `CACHE_KEY` → `…-v2` | Two constants |
| `layout.css` / `theme.css` | Detail table, selected-day indication, focus ring | Extend |
| `index.html` | No change — detail region is created by `render.js` | — |

No new dependencies, no build step, no server component.
