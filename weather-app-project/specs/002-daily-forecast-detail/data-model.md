# Phase 1 Data Model: Selected-Day Detailed Forecast

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md) | **Spec**: [spec.md](./spec.md)

Extends the 001 model. Only `DailyForecast` changes shape; `ForecastSet`, `WeatherCondition`, and
the location/source fields are untouched.

---

## 1. `DailyDetail` *(new)*

The nine FR-007 values for one day. Exactly nine fields — FR-007 is a closed list, so a tenth field
here requires a spec change.

| Field | Type | Unit | Source field | Null when |
|---|---|---|---|---|
| `apparentMax` | `number \| null` | °C | `apparent_temperature_max` | absent or non-finite |
| `apparentMin` | `number \| null` | °C | `apparent_temperature_min` | absent or non-finite |
| `precipChance` | `number \| null` | % (0–100) | `precipitation_probability_max` | absent or non-finite |
| `precipAmount` | `number \| null` | mm | `precipitation_sum` | absent or non-finite |
| `windSpeedMax` | `number \| null` | km/h | `wind_speed_10m_max` | absent or non-finite |
| `windDirection` | `number \| null` | degrees (0–360) | `wind_direction_10m_dominant` | absent or non-finite |
| `uvIndexMax` | `number \| null` | index (unitless) | `uv_index_max` | absent or non-finite |
| `sunrise` | `string \| null` | `HH:MM` local | `sunrise` | not `YYYY-MM-DDTHH:MM` |
| `sunset` | `string \| null` | `HH:MM` local | `sunset` | not `YYYY-MM-DDTHH:MM` |

### Validation rules

- **Every field is independently nullable.** A missing value never invalidates the day, never
  removes the row, and never becomes `0` (FR-012). `0` and `null` are distinct: `precipAmount: 0`
  means *no rain forecast* and renders `0 mm`; `precipAmount: null` means *not supplied* and
  renders `–`.
- `windDirection` is stored as **degrees**, not as a compass label. Conversion to `NW` is a display
  concern and lives in `format.js` (research R4), so the model stays free of presentation.
- `sunrise`/`sunset` are stored as **already-local `HH:MM` strings**, not instants (research R5).
  Storing a `Date` would re-interpret them in the visitor's timezone.
- No cross-field validation. `apparentMin > apparentMax` is not rejected — the provider is the
  authority, and inventing a correction would violate FR-011's no-fabricated-values rule.

---

## 2. `DailyForecast` *(extended)*

```js
{
  date: string,            // "YYYY-MM-DD"        (001, unchanged)
  isToday: boolean,        //                     (001, unchanged)
  condition: WeatherCondition,
  tempMax: number | null,
  tempMin: number | null,
  isAvailable: boolean,
  detail: DailyDetail      // NEW — always present, never null
}
```

**`detail` is always an object**, even for placeholder days. Placeholder days
(`isAvailable: false`) carry a detail object with all nine fields `null`. This keeps every consumer
free of null-checks on `detail` itself, and means `isAvailable` remains the single flag that
decides whether the day has data.

**Invariant**: `isAvailable === false` implies all nine `detail` fields are `null`. The reverse does
not hold — an available day may legitimately have some null fields if the provider omitted them.

---

## 3. `Selection` *(new, not persisted)*

Not a stored entity. A single `string | null` held in `main.js`: the `date` of the selected day, or
`null` before any forecast has loaded.

### State transitions

| From | Event | To | Rule |
|---|---|---|---|
| `null` | forecast loads | `days[0].date` | FR-004 — the current day is pre-selected |
| any | visitor activates day *d* | `d.date` | FR-001, FR-003 — exactly one at a time |
| `d` | visitor re-activates *d* | `d` | FR-002 acceptance 4 — no toggle-off |
| `d` | data refreshes, *d* still present | `d` | FR-015 — selection survives |
| `d` | data refreshes, *d* absent | `days[0].date` | FR-015 + day-rollover edge case |
| any | forecast fails with no cache | `null` | no bar exists, so nothing is selectable |

This table is the specification for `resolveSelectedDate(days, previousDate)` (research R8) and
should map one-to-one onto its unit tests.

---

## 4. Cache record *(version bumped)*

```js
{
  schemaVersion: 2,        // was 1 — see research R6
  expiresAt: number,
  forecastSet: ForecastSet // days now carry `detail`
}
```

Key becomes `tata-weather-forecast-v2`. Existing v1 records fail the version check in `readEntry`
and are discarded, so they are refetched with detail rather than displayed as nine dashes. No
migration code is written — this is the mechanism `cache.js` was built around.

`Selection` is deliberately **not** part of this record (spec Out of Scope: selection does not
survive a reload).

---

## 5. Entity relationships

```text
ForecastSet
 ├── location, sourceName, fetchedAt   (unchanged)
 └── days: DailyForecast[7]
      ├── condition: WeatherCondition  (unchanged)
      └── detail: DailyDetail          NEW — 1:1, always present

Selection ──references──> DailyForecast.date   (transient, in memory only)
```
