# Phase 1 Data Model: City Search

**Feature**: 006-city-search | **Date**: 2026-08-07 | **Research**: [research.md](./research.md)

Three entities are added or changed. Everything downstream of `ForecastSet.days` — the bar, the
daily detail, the hourly strip — is untouched by design (FR-022).

---

## §1 `Place`

The settlement whose weather is on screen. Produced by geocoding normalisation, or taken as the
built-in default.

```js
{
  name: string,           // "Tata", "Zurich"      — provider's English exonym (R3)
  country: string,        // "Hungary"
  region: string | null,  // provider's admin1, or null
  latitude: number,       // 47.65289
  longitude: number       // 18.31838
}
```

**Identity is `latitude` + `longitude`**, at the precision the forecast request sends (FR-015a).
`name`, `country` and `region` are display attributes and carry no identity: the provider returns 21
distinct places named exactly "Tata" ([R4](./research.md)), and both "Munich" and "München" as
separate records in Germany ([R3](./research.md)).

A record is only constructed when `name`, `country`, `latitude` and `longitude` are all usable;
otherwise it is dropped from the result list without failing the search
([contract](./contracts/open-meteo-geocoding.md)).

### The default

```js
export const DEFAULT_PLACE = {
  name: 'Tata',
  country: 'Hungary',
  region: 'Komárom-Esztergom',
  latitude: 47.65289,
  longitude: 18.31838
};
```

A literal, never a lookup — no search is issued on load (FR-017, SC-010). Its coordinates are
byte-identical to both the shipped `FORECAST_URL` and what the geocoding service returns for the
Hungarian Tata ([R6](./research.md)), so searching for the city already shown computes the same cache
key and reuses the same saved copy rather than silently duplicating it.

`region` is carried for label consistency: a searched Tata shows its region, so the default must
too, or the location line would change on a search that changed nothing.

---

## §2 `SearchResultSet`

The outcome of one submitted query. A **discriminated union, not a list plus flags** — the three
outcomes are mutually exclusive and every consumer must handle all three (FR-010, FR-011, FR-013).

```js
{ status: 'ok',       places: Place[] }   // 1..10 matches
{ status: 'empty',    places: [] }        // searched, found nothing (FR-010)
{ status: 'failed' }                      // could not search (FR-011)
```

`'empty'` is a **success**. Conflating it with `'failed'` is the defect
[R2](./research.md) exists to prevent, and it has a specific mechanical cause: the provider omits
the `results` key entirely rather than sending `[]`, so `json.results.length` throws a `TypeError`
that lands in the failure branch. Normalisation MUST read absent and empty `results` as the same
thing.

`places` is capped at 10 by the request's `count`, in provider rank order, never re-sorted and never
deduplicated — two places identical in name and country are both shown (Edge Cases, and "Munich" /
"München" is a live instance).

---

## §3 `ForecastSet` *(existing, extended)*

```js
{
  place: Place,                    // ← replaces `location: string`
  sourceName: 'Open-Meteo',
  fetchedAt: number,
  utcOffsetSeconds: number | null, // now the *chosen* place's offset
  current: CurrentConditions | null,
  days: Day[]                      // unchanged
}
```

`location: 'Tata, Hungary'` — a hard-coded string in `weather-api.js:90` — becomes the `Place` the
set was fetched for. Everything the page names the city on derives from it (FR-008a).

`utcOffsetSeconds` changes meaning without changing type or consumer. It already held "the offset the
provider labelled its times with"; `timezone=auto` makes that the chosen city's offset instead of
Budapest's. The five call sites that consume it — `clockOrNull`, `hoursByDate`, `format.clockLabel`,
`observationAgeMs`, `currentHourLabel` — were written against the offset rather than against Hungary
and need **no logic change** ([R5](./research.md)). This is why FR-009 is far cheaper than it reads.

---

## §4 Page identity (FR-008a)

Six surfaces name the city. All six derive from `ForecastSet.place`; none may be left naming Tata
while another city is shown (SC-011).

| Surface | Today | Becomes |
|---|---|---|
| `<title>` | `Tata Weather — 7-Day Forecast` | `{name} Weather — 7-Day Forecast` |
| `<meta name="description">` | `…for Tata, Hungary, in retro pixel art.` | `…for {name}, {country}, in retro pixel art.` |
| `.masthead__title` | `Tata Weather` | `{name} Weather` |
| `.masthead__location` | `Tata, Hungary` | `{name}, {country}` — plus region when present |
| Current panel heading | `Right now` + place | `{name}` |
| Observation stamp | `Observed at 14:30, Tata local time` | `Observed at 21:15, {name} local time` |

The stamp is the one with a trap. `timezone_abbreviation` is the obvious source and is unusable —
live values are `GMT+9`, `GMT+10`, `GMT`, never `JST` or `AEST`, so the mechanical substitution
yields "Observed at 21:15, GMT+9 local time" ([R5](./research.md)). The place name is the correct
source and cannot disagree with the heading above it.

The `<meta>` description is updated for completeness and consistency, not for crawlers — the page is
client-rendered and a crawler sees the default. FR-008a names it explicitly, so it is set.

---

## §5 Cache: one key, a bounded map

**`localStorage` key**: `tata-weather-forecast-v7` (from `…-v6`).

```js
{
  schemaVersion: 7,
  places: {
    "47.65289,18.31838": { expiresAt: 1786…, forecastSet: {…} },
    "35.6895,139.6917":  { expiresAt: 1786…, forecastSet: {…} }
  }
}
```

**Place key**: `` `${latitude},${longitude}` `` — the coordinates as sent (FR-015a). Not the name,
not name-plus-country, not the provider's `id`.

**Cap: 8 places**, evicting the oldest `expiresAt` on write. One key rather than one key per place
keeps the version-bump discard mechanism working: `readEntry` can only discard shapes on a key it
actually reads, so per-place keys would orphan every old-version record permanently rather than
replacing it ([R7](./research.md)). Worst case ≈ 104 KB against a ~5 MB quota.

**TTL 30 minutes, unchanged.** Two cities visited inside one window are both served from saved copies
(Assumptions).

### Version bump

`v6 → v7` discards every existing entry (FR-016). It is the migration, as every previous bump has
been: a v6 entry is a bare `forecastSet` with `location: 'Tata, Hungary'` and Budapest's offset. Read
under the new shape it has no `place`, so the page could not name a city; and its offset would be
applied to whatever city was on screen. `readEntry`'s existing `schemaVersion !== SCHEMA_VERSION`
check discards it before either can happen, and one refetch restores it.

Both reads keep their existing contract: `readCache(place)` returns a fresh set for that place or
null, `readStaleCache(place)` returns one regardless of age. Both now take a place, and **must never
fall back to another place's entry** when the requested one is absent (FR-015, SC-009) — the stale
path is where that mistake would be easiest to make and hardest to see, since it fires exactly when
the visitor is least able to tell.

---

## §6 Transient UI state

Held in `main.js` closure scope alongside `selectedDate` and `chosenHour`. **Nothing here is
persisted** (FR-002, SC-005) — a reload starts on Tata, matching how the selected day and hour are
already treated.

| State | Type | Notes |
|---|---|---|
| `currentPlace` | `Place` | Starts as `DEFAULT_PLACE` |
| `searchState` | `'idle' \| 'searching' \| 'ok' \| 'empty' \| 'failed'` | Drives FR-013's in-progress indicator and the outcome message |
| `results` | `Place[]` | Cleared when a match is chosen (FR-019a) |
| `searchToken` | `number` | Monotonic; see below |

### Overlapping searches (FR-014)

Increment `searchToken` on submit, capture it, and apply the response only if it still matches on
arrival. A stale response is discarded silently — never rendered, never counted as a failure.

This must guard **both** requests, not just the search. The forecast fetch that follows a chosen
match is the slower of the two and the one whose late arrival would replace a city the visitor has
since moved on from — the visible half of FR-014, and the half a token added only to the search path
would miss.

`AbortController` was considered and rejected: aborting is an optimisation on a request already sent,
the token is needed regardless to decide what to apply, and one mechanism is enough (Constitution V).
