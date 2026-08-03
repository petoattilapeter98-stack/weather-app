# Phase 0 Research: Hourly Detail for the Selected Day

**Feature**: `003-hourly-forecast-detail` | **Date**: 2026-08-03

Every question that could have changed the design, with what was actually checked. Three of these
(R1, R2, R6) were settled by hitting the live API rather than by reasoning, and R2 overturned a
requirement.

---

## R1 — Are all nine hourly values available in the request the page already makes?

**Decision**: Yes. Add nine `hourly=` fields to the existing `FORECAST_URL`. The request count stays
at one, and the host stays `api.open-meteo.com`.

**Verified live** on 2026-08-03 against the real endpoint with the real Tata coordinates. All nine
returned, all 168 values populated, no nulls:

| Spec value (FR-007) | Open-Meteo hourly field | Unit returned |
|---|---|---|
| Temperature | `temperature_2m` | `°C` |
| Feels-like temperature | `apparent_temperature` | `°C` |
| Condition description | `weather_code` | WMO code |
| Chance of precipitation | `precipitation_probability` | `%` |
| Precipitation amount | `precipitation` | `mm` |
| Wind speed | `wind_speed_10m` | `km/h` |
| Wind direction | `wind_direction_10m` | `°` |
| Relative humidity | `relative_humidity_2m` | `%` |
| UV index | `uv_index` | `""` (unitless) |

**Why this matters beyond convenience**: DC-001. The deployed site's CSP permits exactly one
outbound host. Had any of these needed a different endpoint, the feature would have worked in local
development and failed silently in production. It does not — same host, same request, same one call.

**Rationale**: satisfies FR-014 and Constitution IV outright. Switching days or hours costs zero
requests because the whole week's hours are in memory before the page finishes painting.

**Alternatives considered**: A second request issued lazily when the visitor first opens an hour —
rejected: it doubles the call count, adds a loading state that SC-002 forbids, and buys nothing now
that the combined payload is measured at 11 KB (R6).

---

## R2 — How many hours does a day have on a clock-change day?

**Decision**: Always 24, because that is what the source supplies. **This overturned FR-024 as
originally written**, which required 23 or 25 hours on clock-change days and a repeated hour shown
twice.

**Verified live** across both transitions, via the archive endpoint (research only — production
must not call it, per DC-001):

| Range queried | `utc_offset_seconds` | Hours per day | Duplicate timestamps |
|---|---|---|---|
| 2026-03-28 → 03-30 (spring forward) | 7200, fixed | 24, 24, 24 | 0 |
| 2025-10-25 → 10-27 (fall back) | 7200, fixed | 24, 24, 24 | 0 |

On 2026-03-29 the series contains `2026-03-29T02:00` — an hour that does not exist in Hungary that
day. Open-Meteo's `timezone=` parameter applies **one fixed offset per response**, not true
wall-clock time.

**Consequence, accepted rather than fixed**: for a few days after each transition, hour labels can
sit one hour from true Hungarian wall-clock time. Recorded as DC-005.

**Alternatives considered**:

- *Request UTC and convert client-side with `Intl.DateTimeFormat`.* Correct across DST, no
  dependency — but it introduces `Date` parsing and timezone arithmetic into a codebase that
  documents, in two separate modules, why it slices time strings instead of parsing them. Rejected:
  meaningful complexity against Constitution V for a twice-yearly one-hour cosmetic error, and it
  would leave the hourly labels *inconsistent with* the daily sunrise and sunset values, which
  already carry the same fixed-offset limitation.
- *Detect the transition and patch the grid.* Rejected as strictly worse: same arithmetic, plus
  invented data.

**What the design does anyway**: group hours by their date prefix instead of slicing the array into
fixed 24s (R3). Grouping costs the same and stays correct if the source ever changes.

---

## R3 — How are 168 flat hours attached to seven days?

**Decision**: Group `hourly.time` by its `YYYY-MM-DD` prefix into a `Map`, then hand each day the
array for its own date during the existing seven-day walk in `normalizeForecast`.

**Rationale**: the payload is one flat 168-element array per field, not a per-day nesting. The
existing normaliser already walks seven consecutive dates and looks each up in an index — this is
the identical shape of problem, solved the identical way, so it reuses a pattern already in the file
rather than introducing a second one. Grouping by prefix also makes R2's 23/24/25 question moot: a
day gets exactly the hours the source labelled with its date, whatever the count.

**Alternatives considered**: slicing `hours.slice(dayIndex * 24, dayIndex * 24 + 24)`. Rejected —
it hard-codes the 24 that R2 spent its effort not assuming, and it silently misaligns every
subsequent day if the source ever emits a short first day.

---

## R4 — How is an hour identified, and how does it carry across days?

**Decision**: by its `HH:MM` clock label within a day. Carrying across days matches the same label
on the new day; when absent, the nearest available hour by absolute hour difference wins.

**Rationale**: FR-010 is written in exactly these terms — "keep the same clock hour". A label-keyed
lookup is a direct translation, so the code reads like the requirement. R2 confirmed labels are
unique within a day, so a label is a safe key.

**Alternatives considered**: array index (index 16 = 16:00). Rejected — it is only equivalent while
every day has a full 24 hours starting at midnight, which is precisely the assumption R2 exists to
avoid baking in.

**Where it lives**: a new pure module, `hours.js`, holding `hoursForDay`, `resolveChosenHour`, and
`currentHourLabel`. Same justification as `selection.js` in 002: the carry-over and nearest-hour
fallback are branching rules with edge cases, `main.js` is documented as holding no logic of its
own, and the project's tested seam is its pure modules.

---

## R5 — Which new formatters are needed?

**Decision**: **none**. All nine hourly values reuse formatters that already exist.

| Value | Existing function |
|---|---|
| Temperature, feels-like | `temperatureLabel` |
| Condition description | `conditionFromCode(code).label` |
| Chance of precipitation, humidity | `percentLabel` |
| Precipitation amount | `precipitationLabel` |
| Wind speed | `windSpeedLabel` |
| Wind direction | `windDirectionLabel` |
| UV index | `uvIndexLabel` |
| Hour label | `clockLabel` |

**Rationale**: the hourly values are the same physical quantities in the same units as the daily
ones, so `format.js` needs no change at all. `clockLabel` already accepts both the full
`YYYY-MM-DDTHH:MM` form and a bare `HH:MM` — a seam 002 had to fix once — which is exactly the
input this feature produces.

**Consequence**: the `0`-versus-`null` discipline the daily table depends on is inherited for free.
A 0 mm hour and a calm hour render as values, not as gaps, with no new code to get wrong.

---

## R6 — Does the larger payload threaten the cache?

**Decision**: No. Bump the cache schema to v3 and change nothing else.

**Measured** on 2026-08-03, same endpoint and coordinates:

| Request | Bytes |
|---|---|
| Daily only (today's live URL) | 1,502 |
| Daily + nine hourly fields | 11,130 |

7.4× larger, and still 11 KB — roughly 0.2% of a typical 5 MB `localStorage` budget. `writeCache`
already treats a quota failure as survivable, so even the pathological case degrades to a cache miss
rather than an error.

**Rationale for the version bump**: v2 entries have days with no `hours`. Serving one would show an
empty strip for up to the full 30-minute TTL — data that exists upstream but was cached before the
feature shipped. This is the identical situation to 002's v1 → v2 bump, and `cache.js` was built so
that bumping *is* the migration: old entries fail the version check and are refetched. No migration
code is written.

**Correction to an earlier estimate**: this measurement retires the "payload growth is a trade to
weigh" note carried in from the deployment review. There is no meaningful trade at 11 KB.

---

## R7 — How does the strip scroll without moving the page?

**Decision**: set `scrollLeft` on the strip container directly (via `scrollTo`, honouring
`prefers-reduced-motion`). Do **not** call `scrollIntoView` on a tile.

**Rationale**: this is the sharpest trap in the feature. `scrollIntoView` walks *every* scrollable
ancestor, so bringing a tile into view horizontally would also scroll the page vertically — exactly
what FR-013 forbids when an hour is chosen. Setting the container's own `scrollLeft` cannot touch
the page, so the two requirements stop competing:

- **FR-011** (day selected → chosen hour in view): one `scrollTo` on the strip.
- **FR-013** (hour chosen → nothing moves): no scroll call at all.
- **FR-018** (focused off-screen tile in view): free — browsers scroll the nearest scroll container
  natively when focus lands on a focusable child, and that native behaviour is horizontal-only here.

**Alternatives considered**: `scrollIntoView({ block: 'nearest', inline: 'nearest' })`. `block:
'nearest'` is a no-op only when the element is already vertically visible; on a narrow screen with
the strip below the fold it is not, and the page jumps. 002 could rely on `block: 'nearest'` because
it *wanted* the vertical scroll; here it is the bug.

### R7a — the residual hole: a panel that changes height

Removing the explicit scroll call is necessary but **not sufficient** for FR-013. A second, quieter
way the page can move: if the hour panel's height changes between hours — a long condition string
such as "Thunderstorm with heavy hail" wrapping to two lines at 320px where "Clear" does not — the
document's total height changes with it. A visitor scrolled near the bottom then has their scroll
position clamped by the browser, and the page shifts under them without any scroll call being made.

**Decision**: give the hour panel a **stable minimum height** in CSS, sized to its nine rows at their
worst-case wrap. The panel's row count is fixed by FR-007, so the only variable is wrapping, and a
`min-height` removes the vector entirely for a single declaration.

**Why this is the cheap fix**: the alternative — truncating or ellipsising long condition labels —
loses information the visitor asked for. Reserving the space costs nothing, since the panel is the
last content before the freshness stamp.

**Note**: this vector exists only because content *below* the viewport anchor is what changes. The
panel sits below the strip (clarification 1), so the strip itself never moves when the panel
re-renders. Had the panel been placed *above* the strip, every hour choice would have shifted the
strip — the placement decision made during `/speckit-clarify` pays for itself here.

---

## R8 — How is the chosen hour marked without rebuilding the strip?

**Decision**: extend the `markSelected` pattern already in `render.js`. A `markChosenHour` function
toggles a class and `aria-current` on existing tiles and touches nothing else.

**Rationale**: 002's research R2 established that rebuilding a control destroys keyboard focus the
instant the visitor activates it. That reasoning applies unchanged, and harder: FR-013 explicitly
forbids the strip moving or reflowing when an hour is chosen. So the render split extends by one
level:

| Trigger | Rebuilt | Untouched |
|---|---|---|
| Data load | bar, detail region | — |
| Day selected | daily table, **hourly strip** | bar |
| Hour chosen | **hour panel only** | bar, daily table, strip |

**Screen-reader announcement** (FR-019) reuses 002's deferred-`aria-live` trick: the attribute is
attached only after the panel first holds content, so the initial render — which happens with no
visitor input — is not read aloud, while every later change is.

---

## R9 — What does the skip link target?

**Decision**: a real `<a href="#hour-detail">` rendered immediately before the strip, targeting the
hour-detail panel, which carries `tabindex="-1"` so it can receive focus. Visually hidden until
focused, using the standard skip-link pattern.

**Rationale**: FR-018a requires moving focus past all hour tiles. The panel is the first thing after
the strip and is the content the visitor most likely wants, so "past the tiles" and "somewhere
useful" are the same destination. A real anchor needs no JavaScript and works with browser
find-and-jump.

**Alternatives considered**: roving tabindex with arrow keys — considered and rejected during
`/speckit-clarify` (question 3), on the grounds that half-built ARIA is a common way to make
accessibility worse. This is the agreed cheaper substitute.

---

## Open risks carried into Phase 1

None blocking. The two worth watching are tracked in `plan.md`: accidental page scroll from a
mis-implemented R7, and tile width at 320px failing SC-010's six-visible-hours target.
