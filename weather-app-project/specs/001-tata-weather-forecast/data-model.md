# Phase 1 Data Model: Tata 7-Day Weather Forecast Page

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md)

There is no database. These are the in-memory shapes the client builds after normalizing the
Open-Meteo response, plus the one shape persisted to `localStorage`.

---

## Entity: `WeatherCondition`

A named category of weather that determines which sprite is shown. Derived from a WMO code; never
received directly from the API.

| Field | Type | Rules |
|-------|------|-------|
| `category` | string enum | One of `clear`, `partly-cloudy`, `cloudy`, `fog`, `rain`, `snow`, `thunderstorm`, `unknown`. Never null. |
| `label` | string | Human-readable English description, e.g. `"Partly cloudy"`. Never empty. |
| `spriteId` | string | Sprite identifier, always `weather-${category}`. Guaranteed to resolve to an existing asset. |

**Validation rules**:

- Any WMO code outside the mapping table in [research.md](./research.md) §R3 resolves to
  `category: 'unknown'` with label `"Unknown"` — satisfies FR-011.
- A `null`, `undefined`, or non-numeric code is treated the same as an unmapped code.
- `spriteId` is derived, never supplied by the caller, so an unknown category can never produce a
  broken image reference.

---

## Entity: `DailyForecast`

One day of expected weather for Tata. Seven of these make a page.

| Field | Type | Rules |
|-------|------|-------|
| `date` | string | ISO `YYYY-MM-DD` in Tata local time. Required. |
| `isToday` | boolean | True for the first day in the set; used to visually mark today. |
| `condition` | `WeatherCondition` | Required. Falls back to `unknown` rather than being absent. |
| `tempMax` | number \| null | Celsius as provided, unrounded. `null` when the API omits it. |
| `tempMin` | number \| null | Celsius as provided, unrounded. `null` when the API omits it. |
| `isAvailable` | boolean | False when the day is a placeholder for missing data. |

> **Display labels are not stored here.** The weekday (`"Fri"`), display date (`"31 Jul"`), and
> rounded temperature strings are derived at render time by `format.js`. Keeping them out of the
> model honours the dependency rule in
> [contracts/internal-modules.md](./contracts/internal-modules.md) — `weather-api` imports
> `weather-codes` only — and keeps presentation strings in the presentation layer.

**Validation rules**:

- Temperatures are rounded for display only; no unit conversion ever occurs (FR-004 fixes
  Celsius).
- Negative and extreme values are valid and must render without breaking layout — the formatter
  emits e.g. `-12°` and the layout reserves width for a four-character temperature.
- When `tempMax` or `tempMin` is `null`, the UI shows `–` in that slot rather than `0` or a blank.
- When `isAvailable` is false, the day renders as a visibly marked "no data" card and is still
  counted among the seven (the partial-data edge case: missing days are marked, not omitted).
- `tempMin` is not asserted to be ≤ `tempMax`; the provider is trusted, and a swapped pair is a
  display curiosity, not a failure worth erroring on.

---

## Entity: `ForecastSet`

The complete page payload — exactly seven consecutive days plus freshness metadata.

| Field | Type | Rules |
|-------|------|-------|
| `location` | string | Constant `"Tata, Hungary"` (FR-008). |
| `days` | `DailyForecast[]` | Exactly 7 entries, ordered ascending by date, starting with today in Tata local time. |
| `fetchedAt` | number | Epoch milliseconds when the data was retrieved. Drives the FR-013 "last updated" stamp. |
| `sourceName` | string | Constant `"Open-Meteo"` — courtesy attribution. |

**Validation rules**:

- `days.length` is always 7. If the API returns fewer, the set is padded with
  `isAvailable: false` placeholders so the layout and the "7 days" promise hold.
- If the API returns more than 7, the extra days are discarded.
- Days must be strictly consecutive; a gap is filled with an unavailable placeholder rather than
  collapsing the sequence.
- `fetchedAt` older than 24 hours must surface the staleness in the UI (SC-006). In practice the
  30-minute cache TTL means this only occurs if a fetch fails and stale cache is shown as a
  fallback.

---

## Entity: `CacheEntry` (persisted)

The single `localStorage` record. Key: `tata-weather-forecast-v1`.

| Field | Type | Rules |
|-------|------|-------|
| `schemaVersion` | number | Currently `1`. Any other value invalidates the entry. |
| `forecastSet` | `ForecastSet` | The normalized payload as fetched. |
| `expiresAt` | number | Epoch ms — `fetchedAt` + 30 minutes. |

**Validation rules**:

- Read is always defensive: unparseable JSON, a missing field, or a `schemaVersion` mismatch
  discards the entry and is treated as a cache miss. A bad cache must never surface as an error.
- Entries past `expiresAt` are stale: the app refetches, but may fall back to the stale entry if
  the network fails — in which case the age is shown to the visitor.
- All `localStorage` access is wrapped in try/catch. Private-browsing or storage-disabled modes
  degrade to always-fetch silently.
- Bumping `schemaVersion` is the migration mechanism — old entries self-invalidate, so no
  migration code is ever written.

---

## Application state

The page is a small state machine. Each state has a required visual treatment, and every one of
them is styled in the retro pixel-art language (VS-005).

```text
        ┌──────────┐
        │ loading  │──── cache hit (fresh) ────┐
        └────┬─────┘                           │
             │ fetch                           ▼
             ├──── success ──────────────► ┌───────┐
             │                             │ ready │
             ├──── failure + stale cache ─►└───────┘ (with staleness notice)
             │
             └──── failure, no cache ────► ┌───────┐
                                           │ error │
                                           └───────┘
```

| State | Trigger | UI requirement |
|-------|---------|----------------|
| `loading` | Initial render with no fresh cache | Pixel-art loading indication (FR-010). Never a blank page. |
| `ready` | Fresh cache hit, or successful fetch | Seven day cards plus the last-updated stamp. |
| `ready` (stale) | Fetch failed but a stale cache exists | Cached forecast plus a visible notice of its age (SC-006). |
| `error` | Fetch failed with no usable cache | Friendly pixel-art message. No fabricated values, no raw error text, no error codes (FR-009). |

Offline visitors land in `error` (or stale `ready`) quickly rather than hanging — the fetch
carries a 10-second timeout via `AbortSignal.timeout(10000)`.
