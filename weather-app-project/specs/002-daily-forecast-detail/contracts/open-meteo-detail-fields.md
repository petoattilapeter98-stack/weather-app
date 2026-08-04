# External Contract: Open-Meteo Detail Fields

**Date**: 2026-07-31 | **Status**: Verified live against the production endpoint on 2026-07-31

**Amends** [001 contract](../../001-tata-weather-forecast/contracts/open-meteo-forecast.md). Only
the `daily=` parameter changes. Endpoint, authentication, timeout, error handling, and response
envelope are unchanged and remain governed by the 001 contract.

## Request change

`daily=` grows from 3 fields to 12. Every added field is a **daily** field, so the request count
stays at **one** (FR-010, Constitution IV).

| Parameter | Before (001) | After (002) |
|---|---|---|
| `daily` | `weather_code,temperature_2m_max,temperature_2m_min` | the 3 above **plus** `apparent_temperature_max`, `apparent_temperature_min`, `precipitation_probability_max`, `precipitation_sum`, `wind_speed_10m_max`, `wind_direction_10m_dominant`, `uv_index_max`, `sunrise`, `sunset` |

All other parameters (`latitude`, `longitude`, `timezone`, `forecast_days`, `models`) are unchanged.

> **Amended 2026-08-04**: the 001 contract gained a required `models=gfs_seamless` parameter
> ([research.md](../../001-tata-weather-forecast/research.md) §R9). It is reflected in the URL
> below. `uv_index_max` is the field at stake — the more accurate models return it as null, which
> is why `gfs_seamless` was chosen over them. Any future model change must keep it populated or
> FR-007's "UV index" row silently empties.

Fully formed:

```text
https://api.open-meteo.com/v1/forecast?latitude=47.65289&longitude=18.31838&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant,uv_index_max,sunrise,sunset&timezone=Europe%2FBudapest&forecast_days=7&models=gfs_seamless
```

## Response — added fields

Captured live 2026-07-31, HTTP 200, 1496 bytes. Every array has length 7, parallel to `daily.time`.

```json
{
  "daily_units": {
    "apparent_temperature_max": "°C",
    "apparent_temperature_min": "°C",
    "precipitation_probability_max": "%",
    "precipitation_sum": "mm",
    "wind_speed_10m_max": "km/h",
    "wind_direction_10m_dominant": "°",
    "uv_index_max": "",
    "sunrise": "iso8601",
    "sunset": "iso8601"
  },
  "daily": {
    "apparent_temperature_max": [38.0, "…6 more"],
    "apparent_temperature_min": [23.9, "…6 more"],
    "precipitation_probability_max": [0, "…6 more"],
    "precipitation_sum": [0.0, "…6 more"],
    "wind_speed_10m_max": [13.7, "…6 more"],
    "wind_direction_10m_dominant": [150, "…6 more"],
    "uv_index_max": [6.7, "…6 more"],
    "sunrise": ["2026-07-31T05:22", "…6 more"],
    "sunset": ["2026-07-31T20:23", "…6 more"]
  }
}
```

### Contract guarantees relied upon

1. **Units need no conversion.** The returned units are exactly what FR-008 and the spec's
   Assumptions require (°C, %, mm, km/h). No arithmetic is applied to any value.
2. **Timestamps are already Tata-local.** Because `timezone=Europe/Budapest` is pinned, `sunrise`
   and `sunset` come back as `YYYY-MM-DDTHH:MM` with **no offset suffix**. They must be treated as
   opaque local strings, never parsed into a `Date` (research R5).
3. **Arrays are index-parallel to `daily.time`.** The existing `elementAt(array, index)` lookup in
   `normalizeForecast` extends unchanged to the nine new arrays.
4. **`uv_index_max` has an empty unit string.** The label supplies the meaning; no unit is rendered.

### Fields that may be absent or null

The client MUST NOT assume any of the nine are present. Open-Meteo returns `null` inside an
otherwise-valid array when a value cannot be computed for a day. Each field is normalised
independently to `null` (data-model §1), and the affected row renders as unavailable per FR-012 —
this never fails the day or the request.

The existing failure modes from the 001 contract (network error, timeout, non-200, malformed
payload, `{"error": true}`) are unchanged: they fail the whole fetch, and no detail-specific
handling is added.
