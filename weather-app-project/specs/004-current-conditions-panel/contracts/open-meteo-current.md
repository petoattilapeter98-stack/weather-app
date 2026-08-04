# External Contract: Open-Meteo `current` block

**Feature**: 004-current-conditions-panel | **Verified live**: 2026-08-04, 16:10 Europe/Budapest

Amends the API contracts in `specs/001-tata-weather-forecast/contracts/open-meteo-forecast.md`,
`specs/002-daily-forecast-detail/contracts/open-meteo-detail-fields.md` and
`specs/003-hourly-forecast-detail/contracts/open-meteo-hourly-fields.md`. Those remain in force; this
adds one parameter to the same request.

---

## Request

**Host**: `api.open-meteo.com` — unchanged, and this is load-bearing. It is the only outbound
destination the deployed content-security policy permits (DC-001). Retrieving current values from any
other host would pass every local test and fail silently in production.

**Change**: one parameter appended to the existing URL.

```text
&current=weather_code,temperature_2m,apparent_temperature
        ,relative_humidity_2m,precipitation
        ,wind_speed_10m,wind_direction_10m,is_day
```

Everything else is untouched: `latitude`, `longitude`, `daily=`, `hourly=`, `timezone`,
`forecast_days=7`, and `models=gfs_seamless`.

**Request count stays at one** (FR-007, FR-008).

---

## Response

```json
"current_units": {
  "time": "iso8601", "interval": "seconds", "weather_code": "wmo code",
  "temperature_2m": "°C", "apparent_temperature": "°C",
  "relative_humidity_2m": "%", "precipitation": "mm",
  "wind_speed_10m": "km/h", "wind_direction_10m": "°", "is_day": ""
},
"current": {
  "time": "2026-08-04T16:00", "interval": 900, "weather_code": 0,
  "temperature_2m": 40.2, "apparent_temperature": 38.5,
  "relative_humidity_2m": 13, "precipitation": 0.00,
  "wind_speed_10m": 9.2, "wind_direction_10m": 159, "is_day": 1
}
```

| Field | Type | Unit | Maps to |
|---|---|---|---|
| `time` | string | ISO local datetime, **no offset suffix** | `current.time` |
| `interval` | number | seconds (900) | *not stored* — see below |
| `weather_code` | number | WMO | `current.condition` |
| `temperature_2m` | number | °C | `current.temperature` |
| `apparent_temperature` | number | °C | `current.apparent` |
| `relative_humidity_2m` | number | % | `current.humidity` |
| `precipitation` | number | mm | `current.precipitation` |
| `wind_speed_10m` | number | km/h | `current.windSpeed` |
| `wind_direction_10m` | number | degrees | `current.windDirection` |
| `is_day` | number | 1 or 0 | `current.isDay` (boolean) |

Units match the page's existing conventions exactly. No conversion, and no new formatter (research
R7).

`interval` is deliberately not stored. It describes the provider's update cadence, which informs the
freshness threshold (research R2) but is not a value the panel renders and not a decision the runtime
re-derives.

---

## `time` has no timezone suffix — the recurring trap

`timezone=Europe/Budapest` makes the provider shift its times into that fixed offset and drop the
marker. `2026-08-04T16:00` means 16:00 in Tata, not 16:00 UTC and not 16:00 wherever the visitor is.

**Never** construct a `Date` from it directly. For display, slice it (`clockLabel` already does). For
the age calculation, convert using `utc_offset_seconds` from the same response — see `data-model.md`
§3. This is the same rule already documented for `sunrise`, `sunset` and the hourly labels; it is
restated because this is the first value in the codebase whose *arithmetic*, not just its display,
depends on getting it right.

---

## The model pin applies to this block

`models=gfs_seamless` is a request-level parameter. It was the feature's one blocking unknown, and it
is resolved: the pinned model returns a complete current block with every field above populated
(research R1). No change to the pin is required.

Two consequences to know, neither requiring action:

- **The pinned grid cell is not the requested point.** The response resolves to 47.621216 / 18.28125,
  roughly 4 km south-west of Tata, at identical elevation. This already applies to every daily and
  hourly value the page shows and is not new (research R3a).
- **Values differ slightly from the unpinned default**: 0.2 °C on temperature, more on wind. Inside
  the rounding the display applies (research R3).

---

## Field availability notes

- **`precipitation_probability` is available** under `current` and returns a populated percentage. It
  is deliberately **not requested**: it is a forecast quantity, and FR-013 forbids forecast values in
  a panel labelled as observed. See research R4.
- **`is_day` is a genuine daylight flag** at the requested location, verified flipping to `0` at a
  location in darkness. It is the only permitted daylight signal — never the visitor's clock
  (research R5).

---

## Failure modes the normaliser must survive

| Case | Response | Required behaviour |
|---|---|---|
| Provider error | `{"error": true, "reason": "..."}` | Already handled at `weather-api.js:265`. Unchanged. |
| No `current` key | `daily`/`hourly` present, `current` absent | `current: null`; seven days render normally |
| `current` not an object | `null`, array, string | `current: null`; never throws |
| Individual field absent or null | `"temperature_2m": null` | That field alone becomes `null`; the rest survive |
| Field is a non-number | `"temperature_2m": "warm"` | Same — `numberOrNull` rejects it |
| Genuine zero | `"precipitation": 0.00` | **Preserved as `0`**, never collapsed to null |
| `time` malformed | `"time": "not-a-time"` | `time: null`; age unknown; panel still renders if temperature is present |
| `is_day` absent | — | `isDay: null` → daytime sprite (FR-015) |

An unusable `current` block is a **success with no panel**, never a failed request. This mirrors the
rule 003 established for `hourly` (`weather-api.js:295`) and is what FR-010 and FR-012 require.

Requesting a field the API does not recognise returns `{"error": true, "reason": "..."}` for the
*whole* request — every field name above was verified live rather than assumed, because a typo costs
the entire page, not just the panel.
