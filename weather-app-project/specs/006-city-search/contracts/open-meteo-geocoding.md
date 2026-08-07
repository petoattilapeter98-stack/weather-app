# Contract: Open-Meteo Geocoding Search

**Feature**: 006-city-search | **Verified live**: 2026-08-07 | **Research**: [R2](../research.md)

The second host this project has ever called. Its allowance in the deployed CSP is DC-001 and is a
prerequisite for this contract being exercisable in production at all.

## Request

```
GET https://geocoding-api.open-meteo.com/v1/search
      ?name={query}
      &count=10
      &language=en
      &format=json
```

| Parameter | Value | Why |
|---|---|---|
| `name` | the visitor's trimmed query, URL-encoded | Sent only on explicit submit (FR-003) |
| `count` | `10` | FR-007's cap, applied at the provider rather than by slicing the response |
| `language` | `en` | FR-021 — the page is in English. See [R3](../research.md) for what this does *not* do |
| `format` | `json` | Explicit; the default is also JSON |

- **No API key. No custom headers** — adding any would trigger a CORS preflight for no benefit, the
  same reasoning `fetchForecast` records.
- **Timeout**: 10 s, `AbortSignal.timeout`, reusing `REQUEST_TIMEOUT_MS` (FR-011a).
- **Not sent**: `countryCode` filters, pagination, `admin1` narrowing. All out of scope.

Queries shorter than 2 characters are never sent (FR-004). This is enforced client-side, and the
provider agrees with it independently: `name=a` returns zero results.

## Response — matches found

`200`, `Content-Type: application/json`.

```json
{
  "results": [
    {
      "id": 3044083,
      "name": "Tata",
      "latitude": 47.65289,
      "longitude": 18.31838,
      "country": "Hungary",
      "country_code": "HU",
      "admin1": "Komárom-Esztergom",
      "admin2": null,
      "timezone": "Europe/Budapest",
      "population": 23217,
      "elevation": 138.0,
      "feature_code": "PPLA2",
      "postcodes": ["2890"]
    }
  ],
  "generationtime_ms": 0.19
}
```

### Fields consumed

| Field | Type | Used for | Missing ⇒ |
|---|---|---|---|
| `name` | string | Match label, page identity (FR-006, FR-008a) | **record discarded** |
| `latitude` | number | Forecast request; identity (FR-015a) | **record discarded** |
| `longitude` | number | Forecast request; identity (FR-015a) | **record discarded** |
| `country` | string | Disambiguation (FR-006, FR-018) | **record discarded** |
| `admin1` | string \| null | Region, shown when present (FR-006) | omitted from the label |
| `timezone` | string | Carried for reference only — times come from the forecast response's `utc_offset_seconds`, never from this ([R5](../research.md)) | null |

Everything else — `id`, `country_code`, `admin2`, `population`, `elevation`, `feature_code`,
`postcodes`, `*_id` — is **discarded at normalisation**. Notably `id`: FR-015a forbids identifying a
place by a provider identifier, so keeping it would only invite its use.

A record missing any of the four required fields is dropped individually; the rest of the list is
still shown. A search is never failed because one match was malformed — the same per-field
discipline `detailFrom` and `hourlyFrom` already apply.

## Response — no matches ⚠

`200`, and **the `results` key is absent entirely**:

```json
{"generationtime_ms": 0.19025803}
```

Not `"results": []`. Not an error. Code that reads `json.results.length` throws a `TypeError` on the
single most ordinary path this feature has, and the visitor sees FR-011's failure message where
FR-010's "nothing found" belongs — a bug indistinguishable from a provider outage.

**Normalisation MUST treat absent and empty `results` identically**: zero matches, a successful
search. This is the contract's one genuine trap and is called out again in
[data-model.md](../data-model.md) §2.

## Failure modes

| Mode | Observed | Handling |
|---|---|---|
| Network down, DNS failure | `fetch` rejects | FR-011 |
| Timeout | `AbortSignal.timeout` at 10 s | FR-011a, then FR-011 |
| **Rate limited** | **`200` with a zero-byte body** ([R9](../research.md)) | `response.json()` throws → FR-011 |
| HTTP error | non-2xx | `!response.ok` → FR-011 |
| CSP blocks the host | `fetch` rejects; console names the directive | **Production-only.** DC-001/DC-002 |
| Malformed JSON | parse throws | FR-011 |

All six converge on one visitor-facing message. Provider detail goes to `console.warn` only, matching
`ForecastError`'s existing discipline. **No retry** on any of them ([R9](../research.md)).

The CSP row is the only one that cannot be reproduced locally: `npm run serve` sends no CSP, so a
build shipped without the DC-001 change passes every local check and fails for every visitor.

## Forecast request, extended

The existing `FORECAST_URL` becomes a function of a `Place`. Two parameters change; everything else —
all thirty-odd `daily`, `hourly` and `current` fields, `forecast_days=7`, `past_days=1`,
`models=gfs_seamless` — is untouched.

| Before | After |
|---|---|
| `latitude=47.65289&longitude=18.31838` | `latitude={place.latitude}&longitude={place.longitude}` |
| `timezone=Europe%2FBudapest` | `timezone=auto` |

`timezone=auto` resolves the zone from the coordinates and returns `timezone` plus
`utc_offset_seconds` — the value `normalizeForecast` already stores and `observationAgeMs` and
`currentHourLabel` already consume. Verified complete at five locations spanning +10 to −5
([R1](../research.md)).

**The request count does not change**: one request per place shown, and zero for a session that never
searches (FR-017, SC-010). Search requests go to a different host and never touch the CDN or the
bucket (DC-004).
