# External Contract: Open-Meteo `past_days`

**Feature**: 005-yesterday-comparison | **Verified live**: 2026-08-05, 13:45 Europe/Budapest

Amends the API contracts in `specs/001-tata-weather-forecast/contracts/open-meteo-forecast.md`,
`specs/002-daily-forecast-detail/contracts/open-meteo-detail-fields.md`,
`specs/003-hourly-forecast-detail/contracts/open-meteo-hourly-fields.md` and
`specs/004-current-conditions-panel/contracts/open-meteo-current.md`. Those remain in force; this
records only the delta.

---

## The request

One parameter is appended. Nothing else about the URL changes — same host, same endpoint, same fields,
same `models=gfs_seamless` pin, same `forecast_days=7`, same `timezone=Europe/Budapest`.

```diff
  &timezone=Europe%2FBudapest
  &forecast_days=7
+ &past_days=1
  &models=gfs_seamless
```

**Host is unchanged**, which is what keeps DC-001 satisfied and the deployed content-security policy
untouched. Any implementation that reaches a second host to answer "what was it yesterday" is wrong — it
would pass every local test and fail silently in production.

---

## The response delta

| Block | Without `past_days` | With `past_days=1` |
|---|---|---|
| `daily.time` | 7 entries, `[0]` is today | **8 entries, `[0]` is yesterday** |
| every other `daily.*` array | 7 entries | 8 entries, index-aligned with `daily.time` |
| `hourly.time` | 168 entries, `[0]` is today 00:00 | **192 entries, `[0]` is yesterday 00:00** |
| every other `hourly.*` array | 168 entries | 192 entries, index-aligned with `hourly.time` |
| `current.*` | unchanged | **unchanged** — same stamp, same `interval: 900` |
| `utc_offset_seconds` | present | unchanged |
| payload | 11,573 bytes | 12,979 bytes (+12%) |

Observed on 2026-08-05:

```json
{
  "daily":  { "time": ["2026-08-04", "2026-08-05", … 8 total] },
  "hourly": { "time": ["2026-08-04T00:00", … 192 total] },
  "current": { "time": "2026-08-05T13:45", "interval": 900, … }
}
```

### The trap this contract exists to record

**Both arrays now begin in the past, and the two blocks fail differently.**

- `hourly` is safe by construction. `hoursByDate` groups on the date string it reads from each entry, and
  the day loop looks days up by date. Yesterday's 24 records land under a key nothing asks for.
- `daily` is **not** safe. `normalizeForecast` anchors its seven-day walk on `daily.time[0]`, which is now
  yesterday. Left alone, the page shows yesterday through day six, marks yesterday as today, and drops the
  seventh day — with no error anywhere.

The consumer contract is therefore: **index `daily` by date, never by position.** The window's start date
comes from the provider's current date, not from row zero (data-model §5).

---

## Field guarantees for the previous day

Verified across the previous day's full 24 hourly records:

| Field | Guarantee |
|---|---|
| `hourly.time` | 24 entries for the previous calendar date, `00:00` through `23:00`, bare local wall-clock, no offset suffix |
| `hourly.temperature_2m` | 24 finite numbers, **0 nulls observed** |
| `hourly.uv_index` | still fully populated — 0 nulls across all 192 records. The model pin exists to protect UV availability (001 R9) and this parameter does not disturb it |

**No guarantee is assumed beyond availability.** The normaliser treats every previous-day value as
`number | null` with a plausibility bound, on the same terms as every other field in this codebase (§3 of
the data model). A provider that starts returning nulls for a past hour degrades this feature to "no line"
and nothing else.

---

## Provenance: these are not measurements

**The single most important line in this contract.** The previous day's values are the pinned model's
hindcast, not observations. Four models return four different temperatures for the same past hour:

| Model | `temperature_2m` at 2026-08-04T14:00 |
|---|---|
| `gfs_seamless` | 39.4 °C |
| `icon_seamless` | 38.7 °C |
| `ecmwf_ifs025` | 38.8 °C |
| `best_match` | 39.8 °C |

A measurement would not vary by which model was asked. Consumers **MUST NOT** describe these values as
measured, observed, or actual (FR-020).

The same test applied to the `current` block gives the same result — 38.6 °C to 39.8 °C for one instant —
so both sides of the comparison are the same model's output, retrieved in the same response. That is what
makes their difference meaningful (R3). It is also a finding about feature 004's vocabulary that 004 has
not yet absorbed.

---

## Rejected alternatives

| Alternative | Measured | Rejected because |
|---|---|---|
| `past_hours=24` | 24,780 bytes, 408 hourly records | Ignores `forecast_days`; more than doubles the payload |
| `past_hours=24&forecast_hours=168` | 12,876 bytes, 192 records, daily block untouched | Converts hourly from whole calendar days to a rolling window governed by two interacting parameters; yesterday's coverage has zero slack (R4) |
| A separate observations API | — | Different host: forbidden by DC-001, and a second request: forbidden by FR-008/FR-009 |
