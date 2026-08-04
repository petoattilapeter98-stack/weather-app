# External Contract: Open-Meteo Hourly Fields

**Date**: 2026-08-03 | **Status**: Verified live against the production endpoint on 2026-08-03

**Amends** [002 contract](../../002-daily-forecast-detail/contracts/open-meteo-detail-fields.md),
which amends the [001 contract](../../001-tata-weather-forecast/contracts/open-meteo-forecast.md).
Only the `hourly=` parameter is added. Endpoint, host, authentication, timeout, error handling, and
response envelope are unchanged and remain governed by the 001 contract.

**The host does not change**, and must not: the deployed site's CSP permits exactly one outbound
origin (DC-001). Any hourly source on another host would pass local development and fail silently in
production.

## Request change

`hourly=` is added with nine fields. `daily=` is untouched. The request count stays at **one**
(FR-014, Constitution IV).

| Parameter | Before (002) | After (003) |
|---|---|---|
| `hourly` | *absent* | `weather_code,temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,relative_humidity_2m,uv_index` |

`latitude`, `longitude`, `daily`, `timezone`, `forecast_days`, and `models` are unchanged.

> **Amended 2026-08-04**: the 001 contract gained a required `models=gfs_seamless` parameter
> ([research.md](../../001-tata-weather-forecast/research.md) §R9). It is reflected in the URL
> below. The hourly `uv_index` field is the one at stake — `icon_seamless` and `ecmwf_ifs025`
> return it null for all 168 hours, which is why the more accurate models were rejected. Any
> future model change must keep it populated or FR-007's "UV index" row silently empties.

Fully formed:

```text
https://api.open-meteo.com/v1/forecast?latitude=47.65289&longitude=18.31838&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant,uv_index_max,sunrise,sunset&hourly=weather_code,temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,relative_humidity_2m,uv_index&timezone=Europe%2FBudapest&forecast_days=7&models=gfs_seamless
```

## Response — added `hourly` object

Captured live 2026-08-03, HTTP 200, **11,130 bytes** (up from 1,502 without `hourly=`). Every array
has length **168** — 7 days × 24 — and is parallel to `hourly.time`.

```json
{
  "utc_offset_seconds": 7200,
  "timezone": "Europe/Budapest",
  "hourly_units": {
    "time": "iso8601",
    "weather_code": "wmo code",
    "temperature_2m": "°C",
    "apparent_temperature": "°C",
    "precipitation_probability": "%",
    "precipitation": "mm",
    "wind_speed_10m": "km/h",
    "wind_direction_10m": "°",
    "relative_humidity_2m": "%",
    "uv_index": ""
  },
  "hourly": {
    "time": ["2026-08-03T00:00", "...", "2026-08-09T23:00"],
    "temperature_2m": [37, 38.1, 38.7, "..."],
    "apparent_temperature": [38.2, 39.3, 39.9, "..."],
    "precipitation_probability": [1, 3, 4, "..."],
    "precipitation": [0, 0, 0, "..."],
    "wind_speed_10m": [6.8, 6.5, 5, "..."],
    "wind_direction_10m": [170, 187, 216, "..."],
    "relative_humidity_2m": [23, 20, 19, "..."],
    "uv_index": [6.2, 6.65, 6.55, "..."],
    "weather_code": [0, 0, 0, "..."]
  }
}
```

Units confirm every assumption the spec makes: Celsius, millimetres, km/h, degrees, percent, and a
unitless UV index.

## Time format — the load-bearing detail

`hourly.time` entries are `YYYY-MM-DDTHH:MM` with **no offset suffix**, already shifted into the
offset named by `utc_offset_seconds`. They must be **sliced, never parsed into a `Date`** — parsing
re-interprets them against the visitor's timezone and slides every label by hours outside Central
European Time. This is the same rule the 001 contract sets for `sunrise` and `sunset`.

## Clock changes — a fixed offset, not wall-clock time

**Verified across both transitions** on 2026-08-03, using the archive endpoint for research only
(production must not call it — DC-001):

| Range | `utc_offset_seconds` | Hours per day | Duplicate timestamps |
|---|---|---|---|
| 2026-03-28 → 03-30 (spring forward) | 7200, fixed | 24, 24, 24 | 0 |
| 2025-10-25 → 10-27 (fall back) | 7200, fixed | 24, 24, 24 | 0 |

The provider applies **one fixed offset per response**. It returns 24 hours per day unconditionally,
including `2026-03-29T02:00`, an hour that does not exist in Hungary. There is no 23-hour day, no
25-hour day, and no repeated timestamp.

**Consumers must not rely on 24**, even though 24 is what arrives: group by the date prefix and read
the resulting length (data-model §2). **Consumers must not expect wall-clock correctness** across a
transition — see DC-005, an accepted limitation shared with the existing sunrise and sunset values.

## Guarantees this contract does *not* make

- That every array is fully populated. Individual `null`s are normalised per field (data-model §1).
- That `hourly` is present at all. A response with `daily` but no `hourly` must leave the daily
  table working and show the strip's unavailable message (FR-017).
- That `hourly.time` starts at `00:00` of the first day, or that day boundaries fall on multiples
  of 24. Nothing in the design depends on either.
