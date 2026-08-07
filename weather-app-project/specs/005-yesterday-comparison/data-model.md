# Phase 1 Data Model: Yesterday Comparison

**Feature**: 005-yesterday-comparison | **Date**: 2026-08-05

All shapes below are plain JSON-serialisable objects — they cross the `localStorage` boundary, so no
class instances, no `Map`, no `undefined` as a stored value.

The governing decision of this file: **one number is stored, and the sentence is derived.** Yesterday's
matching temperature is extracted during normalisation, while the previous day's hourly records are still
in hand, and everything else is computed from it on the way to the screen.

---

## §1 — `CurrentConditions` *(existing, one field added)*

Produced by `normalizeForecast`, consumed by `render.js` and `current.js`. Unchanged from 004 except for
the final field.

```js
{
  time: '2026-08-05T13:45',  // string | null — ISO local datetime, provider's frame, no offset suffix
  condition: { … },          // unchanged
  isDay: true,               // unchanged
  temperature: 39.8,         // number | null — °C
  apparent: 41.2,            // unchanged
  windSpeed: 9.2,            // unchanged
  windDirection: 159,        // unchanged
  precipitation: 0,          // unchanged
  humidity: 13,              // unchanged
  previousTemperature: 39.0  // number | null — °C at the matching hour yesterday   ← NEW
}
```

### `previousTemperature`

| Property | Rule |
|---|---|
| Type | `number \| null`. Never `undefined` — a 004-shaped record without the field is rejected by the schema bump (§4), so consumers never need a presence guard. |
| Meaning | The temperature at the same clock hour on the previous calendar day, in °C. |
| Not displayed | Nothing renders this value. It exists only as the comparison's baseline (FR-005's "shown as a value in its own right" exclusion, and Out of Scope). |
| `0` vs `null` | The same discipline as every other numeric field: a genuine `0 °C` is preserved as `0`. Yesterday being exactly freezing is a value, not an absence. |

**Why one number and not yesterday's hourly array**: the comparison needs exactly one reading. Carrying
the other 23 would put a day the page never shows into every cached record, for a feature that is one
sentence. It would also invite the next reader to build something out of it, which Out of Scope forbids.

---

## §2 — `TemperatureComparison` *(derived, never stored)*

Produced by `current.js`, consumed by `format.js`. Exists only between the two.

```js
{ direction: 'warmer', degrees: 1 }   // or
{ direction: 'colder', degrees: 3 }   // or
{ direction: 'same',   degrees: 0 }   // or
null                                  // no comparison can be made
```

| Field | Rule |
|---|---|
| `direction` | `'warmer'` \| `'colder'` \| `'same'`. Taken from the sign of the **raw** difference, before rounding. |
| `degrees` | Non-negative integer, always. A magnitude, never signed — the direction carries the sign. `0` if and only if `direction` is `'same'`. |
| the whole object | `null` when no honest comparison exists (§3). `null` is the "render nothing" signal all the way to the DOM. |

### The two invariants

1. **`degrees === 0` if and only if `direction === 'same'`.** This is FR-004 expressed as a type
   constraint. A `{direction: 'warmer', degrees: 0}` would format as "0° warmer than at this time
   yesterday" — the self-contradicting sentence the spec's edge cases call out by name.
2. **`degrees` is derived by rounding the difference, not by differencing rounded values.** `39.4` and
   `38.6` display as `39°` and `39°` but differ by `0.8`, which rounds to `1`. Rounding the operands first
   yields `0` and the wrong sentence. Rounding last is what makes SC-003 true.

### Why not a signed number

The obvious shape is a single `number | null` and a sign test at the far end. It is rejected because
`Math.round(-0.5)` is `-0`, which is falsy-adjacent in none of the useful ways: `-0 === 0` is `true`,
`Object.is(-0, 0)` is `false`, and `String(-0)` is `"0"`. A signed representation makes the "just under
half a degree colder" case depend on which of those three a reader assumed. Separating magnitude from
direction removes the question.

---

## §3 — Choosing the baseline

Performed in `normalizeForecast`, once, while the previous day's hourly records are present.

```text
current.time            2026-08-05T13:45      the observation's own stamp
  → floor to the hour   2026-08-05T13:00      R5: floor, never nearest
  → minus one day       2026-08-04T13:00      the target key
  → look up in hourly.time                    exact string match
  → hourly.temperature_2m at that index       39.0
```

### Rules

| Condition | Result |
|---|---|
| `current` absent, or `current.time` not a valid ISO local datetime | `null` |
| `hourly` absent or malformed | `null` |
| The target key is not in `hourly.time` | `null` — never a neighbouring hour, never an aggregate (FR-007) |
| The value at that index is not a finite number | `null` |
| The value is outside **−90 °C to +60 °C** | `null` — see below |
| Otherwise | the number |

**The plausibility bound** implements FR-005's "implausible" case. It is set at the widest range the
planet has recorded (−89.2 °C Vostok, +56.7 °C Furnace Creek) rather than anything tuned to Hungary,
because its job is to catch a sentinel — a `-9999` where a reading should be — not to second-guess the
weather. A bound narrow enough to be interesting would eventually reject a real record-breaking day, which
is precisely the day a visitor would most want the comparison.

**Date arithmetic**: performed on the date portion of the string, in the provider's frame, never by
constructing a `Date` from the provider string and subtracting 24 hours in the visitor's frame. R6 has the
full argument; the short version is that the provider's stamps are bare local wall-clock with no offset
suffix, and this is the third feature in a row where treating them as instants would be wrong.

**A note on reachability**: with `past_days=1` the previous day always arrives as a complete 24-hour
block (R4), so the "target key missing" row is not expected to fire under the current URL. It is
implemented anyway, because FR-005 requires it and because a truncated payload is exactly the shape 001's
padding rules already exist to absorb.

---

## §4 — Cache schema: 5 → 6

```js
export const CACHE_KEY = 'tata-weather-forecast-v6';   // was …-v5
export const SCHEMA_VERSION = 6;                       // was 5
```

Both change together, as in every previous shape change. The reason is the one `cache.js` already
documents for v5: a record written before this feature has a `CurrentConditions` with no
`previousTemperature`, and serving it would render a panel that silently never shows the line — data that
exists upstream but was cached before the feature shipped. That state would persist for up to the full TTL
and would look exactly like "yesterday's reading was unavailable", which is the one outcome that must mean
what it says.

Cost of the bump: one retrieval per visitor with a warm cache, once. FR-018.

---

## §5 — The start-date resolution *(changed behaviour, no new shape)*

Not a data structure, but the change most likely to break something invisible, so it is specified here
alongside them.

`normalizeForecast` resolves the first day of the seven-day window in this order:

| Step | Source | Condition |
|---|---|---|
| 1 | `current.time`, date portion | `current` present and the stamp is a valid ISO local datetime |
| 2 | `fetchedAtMs` shifted by `utc_offset_seconds` | step 1 unavailable and the offset is a finite number |
| 3 | `daily.time[0]` | neither of the above — preserves 001–004 behaviour exactly |

Everything downstream is unchanged: `indexByDate` still maps date → row, the walk still steps seven
consecutive dates forward, and a date the payload does not contain still becomes a placeholder day. A
payload that begins yesterday now yields the same seven days it did before the parameter was added, which
is FR-012.

**What this must not become**: a check for whether `past_days` was requested, or a slice of the daily
arrays before parsing. Both couple the parser to the shape of the URL, and the next parameter change
breaks them again (R1, alternatives).
