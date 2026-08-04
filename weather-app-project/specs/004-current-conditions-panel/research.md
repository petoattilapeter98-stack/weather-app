# Phase 0 Research: Current Conditions Panel

**Feature**: 004-current-conditions-panel | **Date**: 2026-08-04

All measurements below were taken against the live Open-Meteo endpoint on **2026-08-04 at 16:10
Europe/Budapest** (14:10 UTC), from this repository. Where a number is quoted, it was observed, not
assumed.

---

## R1 — Does the pinned model supply a current block at all?

**This was the feature's one blocking unknown (DC-005).** The existing request pins
`models=gfs_seamless` for a documented reason (001 research R9): the provider's `best_match`
auto-selection ran materially warm overnight at this location, and the two better-scoring
alternatives return `uv_index` as null for every hour. The pin is a request-level parameter, so it
necessarily applies to a `current=` block too. If the pinned model returned no current data, the
feature could not be built as specified.

**Decision**: Append `current=` to the existing URL. The pin is compatible.

**Verified**: `models=gfs_seamless` with
`current=weather_code,temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,is_day`
returned a complete block, every field populated:

```json
"current": {
  "time": "2026-08-04T16:00", "interval": 900, "weather_code": 0,
  "temperature_2m": 40.2, "apparent_temperature": 38.5,
  "relative_humidity_2m": 13, "precipitation": 0.00,
  "wind_speed_10m": 9.2, "wind_direction_10m": 159, "is_day": 1
}
```

All eight FR-002 values are present. **DC-005 resolves in favour of keeping the pin**; no change to
the model selection is needed, and the second-request escape hatch that FR-007/FR-008 forbid is not
required.

**Also confirmed in the same response**: `hourly.uv_index` is still populated (`[0.0, 0.0, 0.0, 0.0]`,
not all-null). Adding `current=` does not disturb the field availability the pin exists to protect.

**Alternatives considered**: Unpinning for the whole request — rejected, see R3. A second unpinned
request for current values alone — rejected outright by FR-007 and FR-008, and by the spec's own
statement that reaching for it signals the approach has drifted.

---

## R2 — How far behind the present is the observation?

**Decision**: Treat the observation as quantized to **15-minute steps**, and treat up to 15 minutes
of age as normal rather than stale.

**Verified**: the response carries `"interval": 900` — 900 seconds, 15 minutes. At a wall-clock time
of 16:10 Europe/Budapest, the observation stamp read `2026-08-04T16:00`: **10 minutes behind**,
consistent with a 15-minute grid rather than a continuously-updated reading.

**This is the finding that forced a spec amendment.** The displayed age a visitor sees is the sum of
two independent lags:

| Source of age | Range |
|---|---|
| The provider's own 15-minute quantization | 0–15 min |
| The page's saved-copy retention (unchanged, 30 min) | 0–30 min |
| **Total displayed age** | **0–45 min** |

The spec fixed the freshness threshold at 20 minutes. Against a mean inherent lag of ~7.5 minutes,
that threshold fires once the saved copy passes ~12.5 minutes old — roughly **58% of the retention
window**. A notice that shows more often than not is wallpaper: visitors stop reading it, and it
stops doing the job FR-011 gave it.

At **30 minutes** the notice fires for roughly the last quarter of the retention window, which is the
region where the reading is genuinely old rather than merely normal. The threshold was amended
accordingly — see "Spec amendments made during planning" in `plan.md`.

**Alternatives considered**: Measuring staleness from fetch time rather than observation time — this
would hide the provider's own lag, and contradicts FR-006, which anchors everything the panel says
about time to the observation itself. Shortening the retention period — already rejected in the
spec's first clarification, on Constitution IV grounds, and R2 does not change that argument.

---

## R3 — Does pinning the model degrade the current values?

**Decision**: Accept the pin. The cost to the current values is negligible.

**Verified**: identical request, with and without `models=gfs_seamless`, seconds apart:

| Value | Pinned `gfs_seamless` | Default `best_match` | Delta |
|---|---|---|---|
| `temperature_2m` | 40.2 °C | 40.4 °C | **0.2 °C** |
| `apparent_temperature` | 38.5 °C | 38.6 °C | 0.1 °C |
| `relative_humidity_2m` | 13 % | 15 % | 2 pp |
| `wind_speed_10m` | 9.2 km/h | 12.2 km/h | 3.0 km/h |
| `wind_direction_10m` | 159° | 176° | 17° |
| `weather_code` | 0 | 0 | — |
| `time` / `interval` | 16:00 / 900 | 16:00 / 900 | — |

Temperature — the panel's headline and the value the pin was originally chosen to fix — differs by
0.2 °C, well inside the rounding the display applies anyway (`temperatureLabel` renders whole
degrees). Wind differs more, which R3a explains.

**R3a — the pinned grid cell is not the requested point.** The two responses resolve to different
coordinates:

| | Latitude | Longitude | Elevation |
|---|---|---|---|
| Requested | 47.65289 | 18.31838 | — |
| Pinned `gfs_seamless` | 47.621216 | 18.28125 | 124.0 m |
| Default `best_match` | 47.655052 | 18.329544 | 124.0 m |

The pinned model's grid is coarser, placing its cell centre roughly 4 km south-west of Tata.
Elevation is identical, so the terrain is comparable, and the wind delta is best explained by the
grid offset rather than by model quality.

**This is not a new characteristic and not this feature's problem to solve.** The same pin, and
therefore the same grid cell, already produces every daily and hourly value the page has shown since
the pin landed. Reopening it would be a change to features 001–003, not to this one. Recorded as a
known characteristic; no action.

---

## R4 — Is `precipitation_probability` available in the current block?

**Decision**: It is available, and it is still excluded from the panel — but the spec's stated reason
was factually wrong and has been corrected.

**Verified**: `current=precipitation_probability` returns
`{"time":"2026-08-04T16:00","interval":900,"precipitation_probability":0}` with `current_units`
giving `"%"`. The field exists and is populated.

The spec's fourth clarification asserted that the value could not be had. That was wrong, and it is
amended. **The decision it supported does not change, because the real argument was never
availability.** A probability is a forecast quantity: what the provider surfaces under `current` is
the prevailing hour's forecast probability, not a measurement of the present. Placing it in a panel
that FR-014 requires to be labelled as observed conditions would put a forecast number inside an
observation, which FR-013 exists to forbid. Availability made the exclusion easy; the exclusion was
never conditional on it.

Practically, the value is also close to meaningless as a present-tense statement: right now it is
either raining or it is not, and measured `precipitation` in millimetres says which. The hourly strip
continues to carry precipitation chance, where a probability belongs.

---

## R5 — Does `is_day` actually flip, and can FR-015 be implemented?

**Decision**: Yes. Use `is_day` as the sole daylight signal, never the visitor's own clock.

**Verified**: `is_day` returned `1` for Tata at 16:00 local. A control probe at a location in
darkness at the same instant (Honolulu, 04:00 local) returned:

```json
{"time":"2026-08-04T04:00","interval":900,"weather_code":3,"temperature_2m":21.4,"is_day":0}
```

The field is a genuine 0/1 daylight flag at the requested location, which is exactly what FR-015
needs. It must not be replaced with local sunrise/sunset arithmetic or with the visitor's clock: a
visitor reading Tata's weather from Tokyo would otherwise see a night sprite in Tata's afternoon.

**Sprite mapping** (FR-015). Only two conditions get a night variant:

| Condition category | Daytime sprite | `is_day: 0` sprite |
|---|---|---|
| `clear` | `weather-clear` | `weather-clear-night` **(new)** |
| `partly-cloudy` | `weather-partly-cloudy` | `weather-partly-cloudy-night` **(new)** |
| `cloudy`, `fog`, `rain`, `snow`, `thunderstorm`, `unknown` | existing | *same as daytime* |

`weather-codes.js` is **not** modified. It maps a WMO code to a category and a base sprite id, and
that mapping is shared with the forecast bar, the daily detail and the hourly strip — all of which
must keep their daytime sprites. The night substitution is a property of *this panel*, so it belongs
in this feature's own module (R8), applied on top of the shared condition.

---

## R6 — What does the panel cost in payload?

**Decision**: Negligible. DC-004's prediction holds.

**Verified**, production URL with and without the `current=` block:

| Request | Bytes |
|---|---|
| Production URL as it stands today | 11,150 |
| Same URL plus the eight `current=` fields | 11,618 |
| **Delta** | **+468 B (+4.2%)** |

The current block is a single set of scalars, not a parallel array, so it adds a fixed few hundred
bytes regardless of `forecast_days`. It never transits the CDN or the bucket — the browser calls the
provider directly — so the hosting cost is zero, and FR-008 holds the request count flat at one.

---

## R7 — How many new formatters does the panel need?

**Decision**: **Zero.** `format.js` is not modified.

This repeats the pleasant surprise of 003 (its research R5), and for the same reason: the panel shows
the same quantities in the same units the page already renders.

| Panel value | Existing formatter |
|---|---|
| Temperature, feels-like | `temperatureLabel` |
| Wind speed | `windSpeedLabel` |
| Wind direction | `windDirectionLabel` |
| Precipitation | `precipitationLabel` |
| Humidity | `percentLabel` |
| Condition | `condition.label` from `weather-codes.js` |
| Observation time | `clockLabel` |

`clockLabel` is the one worth checking rather than assuming, and it already does the right thing:
`format.js:233` accepts *either* a bare `HH:MM` *or* a full ISO local datetime, slicing rather than
parsing. `current.time` arrives as `2026-08-04T16:00`, which is the second form. The comment on that
function records that accepting both forms was itself a bug fix in 003 — a value that passed every
unit test rendered as `–` once the layers were composed. That fix is what makes this feature need no
new formatter.

**The staleness statement of FR-011 is fixed text, not a duration.** FR-011 requires the panel to
state that the reading is not current; it does not require it to say by how much. A static sentence
satisfies FR-011 and VS-005, needs no formatter, and avoids a second relative-time string competing
with the footer's existing "Updated N minutes ago" stamp. The `0`-versus-`null` discipline comes
along with the existing formatters unchanged: calm wind renders `0 km/h`, a dry hour renders `0 mm`,
and only a genuinely absent value renders `–`.

---

## R8 — Where does the panel's logic live?

**Decision**: One new pure module, `public/scripts/current.js`.

Principle V warns against premature abstraction, so a new module needs a reason. This one has three
pieces of real logic, each wrong in an invisible way if it slips:

1. **`observationAgeMs(observationTime, utcOffsetSeconds, nowMs)`** — the age calculation must be
   done in the *provider's* frame. `current.time` carries no offset suffix, exactly like `sunrise`,
   `sunset` and the hourly labels before it, so constructing a `Date` from it re-interprets it in the
   visitor's timezone. A visitor in Tokyo would see every reading as seven hours stale. This is the
   same trap `currentHourLabel` in `hours.js` was written to avoid, and it is worth testing for the
   same reason.
2. **`isObservationStale(ageMs)`** — the FR-011 threshold, in one place (R2).
3. **`spriteForCurrent(condition, isDay)`** — the FR-015 night rule, including the "no daylight signal
   → use the daytime sprite" fallback that must not degrade into guessing from the visitor's clock.

`main.js` is documented as "orchestration only — no logic of its own", and this project's tested seam
is its pure modules; `render.js` is deliberately logic-free and untested. Inlining these three would
not violate the constitution — it would leave the feature's only real logic in the two files nobody
tests. This is the identical argument made for `selection.js` in 002 and `hours.js` in 003, and the
same judgement holds.

**Alternatives considered**: extending `hours.js`, which already does provider-frame time arithmetic
— rejected, because that module's contract is "which hour of the selected day is being inspected",
and current conditions are not part of the selected day at all. Putting the threshold in `cache.js`
next to the TTL — rejected: retention and freshness are deliberately different numbers answering
different questions (R2), and colocating them invites a future edit that silently ties them together.

---

## R9 — Cache schema

**Decision**: Bump `CACHE_KEY` to `tata-weather-forecast-v5` and `SCHEMA_VERSION` to `5`.

The stored `ForecastSet` gains a `current` property, so a v4 entry read by v5 code would render a
page with no panel for up to a full retention period — data that exists upstream but was saved before
the feature shipped. The bump *is* the migration: `cache.js:66` discards any entry failing the
version check and refetches, which is why no migration code exists in this project and none is added
here.

The v5 entry costs one extra retrieval per visitor holding a warm v4 cache, once.

---

## R10 — When is the panel omitted entirely?

**Decision**: Omit when there is no `current` block, or when the current temperature is absent.
Otherwise render, marking individual absent values as unavailable.

FR-009 and FR-010 pull in opposite directions and the boundary needs to be explicit. FR-009 keeps a
missing value visible as a labelled row rather than dropping it — the discipline the daily and hourly
detail already follow. FR-010 omits the whole panel when there is nothing worth showing.

The temperature is the dividing line because FR-003 makes it the panel's headline: a hero-sized `–`
is worse than no panel, while a panel with a known temperature and an unavailable humidity is still
answering the visitor's question. Everything below the headline follows FR-009.

The rest of the page is untouched in every case. A malformed or absent `current` block must never
fail the request, exactly as an unusable `hourly` block does not (`weather-api.js:295`) — the
normaliser returns a `ForecastSet` whose `current` is `null` and the seven days render as they do
today.

---

## Summary of decisions

| # | Decision | Basis |
|---|---|---|
| R1 | Keep `models=gfs_seamless`; append `current=` to the one existing request | Verified live — all 8 fields present |
| R2 | Freshness threshold 30 min, not 20 | Verified 15-min quantization; 20 min would fire ~58% of the time |
| R3 | Accept the pin's coarser grid | 0.2 °C on the headline; pre-existing since 001, not this feature's to reopen |
| R4 | Exclude precipitation probability; correct the spec's reason | Field exists but is a forecast, and FR-013 forbids forecasts in the panel |
| R5 | Use `is_day`; two new night sprites; `weather-codes.js` untouched | Verified the flag flips |
| R6 | No payload concern | +468 B, +4.2% |
| R7 | No new formatters; static staleness sentence | `clockLabel` already accepts the ISO form |
| R8 | One new pure module, `current.js` | Three pieces of invisible-if-wrong logic; matches 002/003 precedent |
| R9 | Cache schema v4 → v5 | Stored shape gains `current` |
| R10 | Omit the panel with no `current` or no temperature; otherwise per-value unavailability | FR-003 makes temperature the headline |
