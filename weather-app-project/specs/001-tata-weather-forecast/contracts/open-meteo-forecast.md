# External Contract: Open-Meteo Forecast API

**Date**: 2026-07-31 | **Status**: Verified live against the production endpoint on 2026-07-31;
`models` parameter added and re-verified 2026-08-04 (see [research.md](../research.md) §R9)

This is the one external dependency of the feature. It is consumed directly from the visitor's
browser — there is no proxy and no server component.

## Request

```text
GET https://api.open-meteo.com/v1/forecast
```

| Parameter | Fixed value | Why |
|-----------|-------------|-----|
| `latitude` | `47.65289` | Tata, Hungary (Open-Meteo geocoding, GeoNames id 3044083) |
| `longitude` | `18.31838` | as above |
| `daily` | `weather_code,temperature_2m_max,temperature_2m_min` | Exactly the three fields FR-003 needs — nothing more |
| `timezone` | `Europe/Budapest` | Day buckets align to Tata local time regardless of visitor timezone |
| `forecast_days` | `7` | FR-001 |
| `models` | `gfs_seamless` | **Required.** Omitting it selects Open-Meteo's `best_match` default, which carries a +2.9 °C overnight warm bias at this location — see [research.md](../research.md) §R9 |

Fully formed:

```text
https://api.open-meteo.com/v1/forecast?latitude=47.65289&longitude=18.31838&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Europe%2FBudapest&forecast_days=7&models=gfs_seamless
```

**Do not remove `models`, and do not switch it to `icon_seamless` or `ecmwf_ifs025` without
reading §R9 first.** Those two models score better on temperature but return `uv_index` as null
for every hour, which silently empties a spec'd row in the detail panels.

**Authentication**: none. No API key, no header, no token.

**Client requirements**: `GET`, no custom headers (none are needed, and adding any would trigger a
preflight for no benefit). A 10-second timeout via `AbortSignal.timeout(10000)`.

## Response — success (HTTP 200)

Actual response body, trimmed, captured 2026-07-31:

```json
{
  "latitude": 47.655052,
  "longitude": 18.329544,
  "generationtime_ms": 1.669,
  "utc_offset_seconds": 7200,
  "timezone": "Europe/Budapest",
  "timezone_abbreviation": "GMT+2",
  "elevation": 130.0,
  "daily_units": {
    "time": "iso8601",
    "weather_code": "wmo code",
    "temperature_2m_max": "°C",
    "temperature_2m_min": "°C"
  },
  "daily": {
    "time": ["2026-07-31", "2026-08-01", "2026-08-02", "2026-08-03", "2026-08-04", "2026-08-05", "2026-08-06"],
    "weather_code": [0, 3, 3, 1, 3, 2, 1],
    "temperature_2m_max": [39.3, 41.0, 36.8, 37.8, 39.0, 40.3, 38.9],
    "temperature_2m_min": [26.2, 27.0, 25.8, 25.2, 25.4, 26.3, 27.3]
  }
}
```

### Fields the client relies on

| Path | Type | Notes |
|------|------|-------|
| `daily.time[]` | string[] | ISO `YYYY-MM-DD`, ascending, in the requested timezone |
| `daily.weather_code[]` | number[] | WMO code — see the mapping in [research.md](../research.md) §R3 |
| `daily.temperature_2m_max[]` | (number \| null)[] | Celsius |
| `daily.temperature_2m_min[]` | (number \| null)[] | Celsius |

The four `daily.*` arrays are **parallel** — index `i` describes the same day across all of them.
Everything else in the payload (`elevation`, `generationtime_ms`, `daily_units`, the echoed
coordinates) is ignored. Note that the echoed `latitude`/`longitude` are the provider's nearest
grid point, not the requested values; this is expected and must not be treated as an error.

## Response — errors

```json
{ "error": true, "reason": "Cannot initialize WeatherVariable from invalid String value ..." }
```

Returned with a `4xx` status for a malformed request. Rate limiting returns `429`.

## Client-side handling contract

`weather-api.js` must guarantee the following, so that no failure mode ever reaches the visitor as
a raw error:

| Situation | Required behaviour |
|-----------|--------------------|
| HTTP 200, well-formed, 7 days | Normalize to a `ForecastSet` of 7 days |
| HTTP 200, fewer than 7 days | Pad to 7 with `isAvailable: false` placeholders |
| HTTP 200, more than 7 days | Truncate to the first 7 |
| `daily.time` missing or not an array | Throw a normalized error → `error` state |
| Parallel array shorter than `daily.time` | Missing entries become `null` temps / `unknown` condition, `isAvailable: false` |
| `weather_code` unmapped, null, or non-numeric | `unknown` category and fallback sprite (FR-011) |
| `temperature_2m_max/min` entry is `null` | `null` in the model; UI renders `–` |
| HTTP 4xx/5xx, or `error: true` in the body | Throw a normalized error → `error` state |
| Network failure / timeout / offline | Throw a normalized error → `error` state |

Thrown errors carry a generic, visitor-safe message. Provider text such as `reason` may be logged
to the console for debugging but must never be rendered (FR-009).

## Terms of use

Free for non-commercial use; roughly 10,000 API calls/day. The 30-minute client cache keeps a
visitor to about 2 calls per hour, leaving enormous headroom. The page shows a courtesy
"Weather data by Open-Meteo" credit. No API key means no secret is exposed by the static site.
