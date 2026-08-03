# Phase 1 Data Model: Hourly Detail for the Selected Day

**Feature**: `003-hourly-forecast-detail` | **Date**: 2026-08-03

Shapes only — no DOM, no network. Everything here is produced by `normalizeForecast` and consumed by
`render.js`. The existing `ForecastSet` and `DailyForecast` shapes are unchanged except for one
added field on each.

---

## 1. `HourlyForecast`

One hour of one day. Produced by `hourlyFrom(hourly, index)` in `weather-api.js`.

```js
{
  time:          '16:00',   // string, always 'HH:MM' — never null; an hour with no
                            // usable timestamp is dropped, not carried as a gap
  condition:     { spriteId, label },  // from conditionFromCode(), never null
  temperature:   28.4,      // number | null, °C
  apparent:      30.1,      // number | null, °C
  precipChance:  40,        // number | null, %
  precipAmount:  0.2,       // number | null, mm
  windSpeed:     14.2,      // number | null, km/h
  windDirection: 170,       // number | null, degrees
  humidity:      62,        // number | null, %
  uvIndex:       6.2        // number | null, unitless
}
```

### Rules

- **`time` is the identity.** Unique within a day (research R2), and the key FR-010's carry-over
  matches on. Stored reduced to `HH:MM` by slicing, never by parsing a `Date` — the source returns
  times already in its own fixed local offset with no suffix, so constructing a `Date` would
  re-interpret them against the visitor's timezone. This is the same trap `format.js` and
  `weather-api.js` each already document.
- **`0` is a value, `null` is a gap.** 0 mm of rain, 0 % chance, and calm wind are forecasts and
  must render as `0 mm`, `0%`, `0 km/h`. Only `null` renders as `–` (FR-016). `numberOrNull` already
  draws this line correctly and is reused unchanged.
- **Each field normalises independently.** A field the source omitted, sent as `null`, or sent as a
  non-number becomes `null` for that field alone. It never fails the hour, the day, or the request.
- **`condition` is never null**, because `conditionFromCode(null)` already returns the "unknown"
  sprite and label. An hour with an unusable weather code still draws a tile.

---

## 2. `DailyForecast` *(existing — one field added)*

```js
{
  date, isToday, condition, tempMax, tempMin, isAvailable,
  detail,                    // unchanged — the nine daily values from 002
  hours: [HourlyForecast]    // NEW — ordered, may be empty
}
```

### Rules

- **Ordered by time ascending**, in the order the source supplied them.
- **Length is whatever the source gave for that date** — 24 in practice, never assumed (FR-024,
  research R2, R3). Consumers must read `hours.length`, never hard-code 24.
- **`hours: []` is legal and meaningful**: the day has daily data but no hourly data. FR-017 requires
  the strip area to show its unavailable message while the daily table keeps working. A placeholder
  day (`isAvailable: false`) also gets `[]`.
- **No `isPast` field.** Whether an hour has passed depends on the current time, which changes while
  the page is open; baking it into cached data would freeze it. It is derived at render time from
  `currentHourLabel` (§4) and `day.isToday`.

---

## 3. `ForecastSet` *(existing — one field added)*

```js
{
  location, sourceName, fetchedAt,
  utcOffsetSeconds: 7200,   // NEW — number | null, echoed from the payload
  days: [DailyForecast]     // exactly 7, unchanged
}
```

`utcOffsetSeconds` exists for one purpose: computing "now" in the *same* time frame the hour labels
were generated in (§4). Using the source's own offset rather than the visitor's clock or a hard-coded
`+02:00` keeps the current-hour marking consistent with the labels it is marking, including when the
source's fixed offset is itself an hour off after a clock change (DC-005).

`null` when the payload omits it — the current-hour marking then degrades to "no hour marked as
current", never to a wrong one.

---

## 4. Derived values — `hours.js` (pure)

No stored state; three total functions, none of which throw.

### `hoursForDay(day)`

`day → HourlyForecast[]`. Returns `day.hours` when it is a non-empty array, `[]` otherwise. Exists so
every consumer treats "no hours" identically without repeating the guard.

### `currentHourLabel(nowMs, utcOffsetSeconds)`

`→ 'HH:MM' | null`. The current hour in the source's frame:
`new Date(nowMs + utcOffsetSeconds * 1000)`, read with `getUTC*`, formatted `HH:00`.

Returns `null` when `utcOffsetSeconds` is not a finite number, which is what makes the marking
degrade safely rather than defaulting to the visitor's own timezone.

### `resolveChosenHour(hours, previousLabel, fallbackLabel)`

`→ 'HH:MM' | null`. The label that should be chosen. **Total**: whatever it is handed, it returns
either `null` or a label genuinely present in `hours`.

Resolution order:

1. `hours` empty → `null`.
2. `previousLabel` present in `hours` → keep it. *(FR-010 carry-over, FR-020 refresh)*
3. `previousLabel` set but absent → **nearest by absolute hour difference**; ties resolve to the
   earlier hour. *(FR-010 fallback)*
4. No `previousLabel` → same nearest-match against `fallbackLabel` (the current hour on first load).
5. `fallbackLabel` also null → first hour in the array.

Step 3 never fires against the current source's uniform grid (research R2). It is implemented and
tested regardless, because the alternative is code that silently returns `null` the first time the
source changes shape.

---

## 5. Cache schema v2 → v3

`CACHE_KEY` → `'tata-weather-forecast-v3'`, `SCHEMA_VERSION` → `3`. Two constants; no other change to
`cache.js`.

A v2 entry has days with no `hours`, so serving one would show an empty strip for up to the full
30-minute TTL — data that exists upstream but was cached before this feature shipped. The version
check discards those entries and refetches, which is the migration mechanism `cache.js` was built
around, so no migration code is written. Identical in kind to 002's v1 → v2 bump.

Measured payload after the bump: ~11 KB (research R6). `writeCache` already swallows a quota failure
as survivable.

---

## 6. Selection state *(in `main.js`, not persisted)*

| State | Type | Lifetime |
|---|---|---|
| `selectedDate` | `'YYYY-MM-DD' \| null` | page visit — existing, unchanged |
| `chosenHour` | `'HH:MM' \| null` | page visit — **new** |

Neither is written to storage. A reload starts on today at the current hour; the FR-010 carry-over
applies within one visit only.

`chosenHour` is deliberately a bare label, not an object or an index: it is the thing FR-010 carries
across days, and holding a reference to an `HourlyForecast` from a previous day would make "the same
hour tomorrow" a lookup against stale data rather than a match on a label.
