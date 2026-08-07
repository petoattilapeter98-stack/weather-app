# Phase 0 Research: Yesterday Comparison

**Feature**: 005-yesterday-comparison | **Date**: 2026-08-05

All measurements below were taken against the live Open-Meteo endpoint on **2026-08-05 at 13:45
Europe/Budapest**, from this repository, using the URL `weather-api.js` already sends. Where a number
is quoted, it was observed, not assumed.

The spec flagged two questions for planning (DC-005). Both are answered here — one of them not in the
direction the spec's author expected — and a third was uncovered while answering the second.

---

## R1 — Does requesting the previous day shift the seven-day window?

**This was the spec's second blocking unknown (DC-005, FR-012).** `normalizeForecast` anchors its
seven-day walk on the payload's *first* daily row:

```js
const startMs = toUtcMs(daily.time[0]);   // weather-api.js:357
```

**Decision**: Re-anchor the walk on the current date in the provider's own frame, rather than on
`daily.time[0]`.

**Verified**: the shift is real and exactly as predicted.

| Request | `daily.time[0]` | `daily.time.length` | `hourly.time[0]` | `hourly.time.length` |
|---|---|---|---|---|
| current URL | `2026-08-05` | 7 | `2026-08-05T00:00` | 168 |
| `&past_days=1` | **`2026-08-04`** | **8** | `2026-08-04T00:00` | 192 |

Left unchanged, the page would walk seven days forward from **yesterday**: the bar would show
2026-08-04 through 2026-08-10, mark yesterday as today, drop the seventh day entirely, and select
yesterday by default. Every one of those is a visible defect, and none of them would announce itself
as related to this feature.

**The hourly side needs no change.** `hoursByDate` (`weather-api.js:289`) groups by the date string it
finds in each `hourly.time` entry, and the day loop looks days up by date (`hourlyByDate.get(date)`).
Yesterday's 24 records land under a key no day asks for and are simply never read. This is not luck —
it is the grouping-by-date design absorbing an input it was never tested against, and it is worth
noting that the daily side broke precisely because it indexes by *position* instead.

**Alternatives considered**:

- *Anchor on the last row minus six days* — rejected. It trades a dependency on the first row for a
  dependency on the last, and a short payload (which 001 explicitly pads for) would silently move the
  window backwards.
- *Slice yesterday off the daily arrays before normalising* — rejected. It puts a
  parameter-specific correction inside the normaliser, so the shape of the URL and the shape of the
  parser drift apart; the next parameter change breaks it again.
- *Leave `daily.time[0]` and accept the shift* — rejected outright by FR-012.

The re-anchoring is worth doing on its own merits. The current code trusts the provider to send today
first; that has been true so far because nothing asked it to be otherwise. It is a latent assumption,
and this feature is simply the first thing to stand on it.

---

## R2 — Are the previous day's values measurements, or model output?

**This was the spec's first blocking unknown (DC-005, FR-020), and the answer is the one the spec
warned about.** The feature's honesty depends on it: the user's original framing was "this compares
two measurements, not a measurement against a forecast."

**Decision**: They are **model output**, not measurements. FR-020 therefore fires, and the line's
wording must not describe either side as a measurement or an observation.

**Verified** by a test that distinguishes the two cases decisively. A measurement is a property of the
world: every model would report the same number for it. Model output is a property of the model. Asking
four models for **the same past hour** — 2026-08-04 14:00, which had already happened:

| Model | `temperature_2m` at 2026-08-04T14:00 |
|---|---|
| `gfs_seamless` *(the pinned model)* | 39.4 °C |
| `icon_seamless` | 38.7 °C |
| `ecmwf_ifs025` | 38.8 °C |
| `best_match` | 39.8 °C |

A 1.1 °C spread across four models for an hour that is over. These are hindcasts — each model's
reconstruction of yesterday — not a reading taken from an instrument at Tata.

**What this changes**: nothing about whether the feature ships, and everything about what it may say.
The line must not carry "measured", "observed", "actual", or any equivalent. Plain
`3° colder than at this time yesterday` claims nothing about provenance and stays true regardless.
See R3 for why the comparison is nonetheless sound.

**Alternatives considered**:

- *Source yesterday's value from an observations archive instead* — rejected. It is a different host,
  which DC-001 forbids outright: the deployed CSP permits exactly one outbound origin, so it would pass
  every local test and fail silently in production. It is also a second request, forbidden by FR-008.
- *Drop the feature* — rejected. The spec anticipated this outcome and fixed the response in advance:
  soften the wording, do not abandon the feature. R3 shows the comparison is defensible.

---

## R3 — Then is the comparison meaningful at all?

**Uncovered while answering R2, and it cuts the other way.** If yesterday's value is model output, the
obvious worry is that the line compares a measurement against a model. So: is the *current* value a
measurement? Same test, same instant, four models:

| Model | `current.temperature_2m` at 2026-08-05T13:45 |
|---|---|
| `gfs_seamless` *(the pinned model)* | 39.8 °C |
| `icon_seamless` | 39.0 °C |
| `ecmwf_ifs025` | 38.6 °C |
| `best_match` | 39.7 °C |

**The `current` block is model-derived too** — a 1.2 °C spread for a single instant that is happening
now. It is the pinned model's analysis of the present, not a station reading.

**Decision**: The comparison is sound, and is *better* grounded than the mixed case would have been.
Both sides come from **the same model, for the same location, in the same response**. Their difference
is a coherent quantity: it is what one consistent model says changed between yesterday and now. Had one
side been a station observation and the other a hindcast, the difference would have carried the gap
between instrument and model as well as the change in the weather, and a 1 °C model bias would have
shown up as a 1 °C "change" that never happened.

**This finding reaches beyond feature 005, and is flagged rather than acted on here.** Feature 004
describes its panel as observed conditions and its values as measurements — its FR-013 forbids forecast
data in the panel, its spec repeatedly says "observation", and the README states "its values are
measurements". On this evidence that framing is imprecise: the panel shows the pinned model's estimate
of the present, which is a stronger claim than "forecast" but weaker than "measurement". Correcting 004's
language is **out of scope for this feature** and is not done here. It is recorded so it is not lost, and
because 005 must not lean on the premise while it stands unexamined — which is exactly why the line's own
wording stays neutral (R2) rather than inheriting 004's vocabulary.

---

## R4 — Which request parameter, and what does it cost?

**Decision**: `&past_days=1`.

**Verified**, all three candidates measured against the real field set on the real URL:

| Option | Bytes | Δ vs today | `daily` block | `hourly` records | Yesterday coverage |
|---|---|---|---|---|---|
| *(today's URL)* | 11,573 | — | 7 days, starts today | 168 | none |
| **`past_days=1`** | **12,979** | **+1,406 (+12%)** | 8 days, **starts yesterday** | 192 | full calendar day, 00:00–23:00 |
| `past_hours=24` | 24,780 | +13,207 (+114%) | 7 days, starts today | 408 | from the current clock hour |
| `past_hours=24&forecast_hours=168` | 12,876 | +1,303 (+11%) | 7 days, starts today | 192 | from the current clock hour |

The fourth row is the interesting one, and it was measured rather than dismissed: it leaves the daily
block untouched — no R1 problem at all — for slightly *fewer* bytes than `past_days=1`.

**It was still rejected**, for two reasons that outweigh saving a small code change:

1. **It converts the hourly array from whole calendar days into a rolling window.** `past_hours=24`
   alone ignores `forecast_days` and returns 408 records (17 days); pinning it back to 192 requires
   `forecast_hours=168` as well, so the hourly extent becomes the product of two interacting parameters
   rather than a direct statement of intent. Whether the seventh day still arrives complete then depends
   on arithmetic no one will re-derive when they next touch the URL. The entire codebase — `hoursByDate`,
   the day loop, the hourly strip — is built on "hourly data comes in whole calendar days". This would
   quietly stop being true while every test still passed. Constitution V.
2. **Yesterday's coverage has zero slack.** The window begins at exactly the current clock hour minus
   24, which is exactly the record the comparison needs (R5). One boundary condition anywhere in the
   provider's rounding and the line disappears, on some hours, for reasons no one would reproduce.
   `past_days=1` returns yesterday's full 24 hours no matter what time it is asked.

`past_days=1` costs +12% on a payload that never transits the CDN or the bucket (DC-004), and buys a
correction the codebase wanted anyway (R1).

**Also confirmed in the same responses**:

- `hourly.uv_index` remains fully populated with `past_days=1` — 0 nulls across all 192 records. The
  model pin exists to protect UV availability (001 R9), and this parameter does not disturb it.
- The `current` block is untouched: `current.time` reads `2026-08-05T13:45` with and without the
  parameter, and `interval` stays 900.
- Yesterday's 24 hourly temperatures arrive complete: 24 records, **0 nulls**.

---

## R5 — Which hour is "the same time yesterday"?

**Decision**: **Floor the observation to its hour, then subtract 24 hours.** This amends the spec.

*The spec's fifth clarification said "the hour **nearest** the current observation's own timestamp".
That is wrong at one end of the day, and the error is not cosmetic.*

The observation is quantized to 15-minute steps (004 R2), so its stamp is rarely on the hour. Consider
an observation at **23:45**:

| Rule | Result | Lands on |
|---|---|---|
| Round to nearest hour, then −24 h | 00:00 → −24 h → **2026-08-05T00:00** | **today** |
| −24 h, then nearest record | 2026-08-04T23:45 → **2026-08-05T00:00** | **today** |
| **Floor to the hour, then −24 h** | 23:00 → −24 h → **2026-08-04T23:00** | **yesterday** ✓ |

Both "nearest" rules can land on a record dated *today* while the line says "yesterday". A page whose
whole design premise is not making claims it cannot support must not ship a sentence that names the
wrong day for 15 minutes out of every hour at the day boundary.

Flooring costs at most 59 minutes of temporal precision against nearest-hour's 30, and buys a label that
is always true. On a quantity that moves by a degree or two an hour, the label is worth more than the
half hour. It is also the plain-language reading of "the same time yesterday": the same clock hour.

**Worked example, from today's live data** — this rule is not free, and the difference is visible:

- Observation: `2026-08-05T13:45`, 39.8 °C.
- Floor → 13:00; −24 h → `2026-08-04T13:00` → **39.0 °C** → difference +0.8 → rounds to 1 → *"1° warmer
  than at this time yesterday"*.
- Nearest → 14:00; −24 h → `2026-08-04T14:00` → 39.4 °C → difference +0.4 → rounds to 0 → *"about the
  same as yesterday"*.

Two different sentences from one instant. Whichever rule is chosen must be chosen deliberately, which is
why this is recorded rather than left to the implementation.

**A consequence worth stating**: with `past_days=1`, the floored hour always exists — yesterday arrives
as a full calendar day (R4), so every one of the 24 possible target hours is present. The
"matching hour missing" edge case in the spec is therefore expected to be unreachable in practice under
the current URL. It is still implemented, because FR-005 requires it and because a truncated payload is
exactly the shape 001 already pads for.

---

## R6 — Clock changes

**Decision**: Do the arithmetic on the provider's local date-time strings, not on UTC instants, and let
a missing record produce no line.

Hungary shifts its clock twice a year. On those two days "24 hours ago" and "the same clock hour
yesterday" are not the same instant, and one local hour either occurs twice or not at all.

Working in the provider's own frame — its `hourly.time` strings are bare local wall-clock, no offset
suffix — makes the *label* correct by construction: `2026-10-25T02:00` means what the visitor's clock
said. On the spring-forward day the target hour may not exist in the array, in which case FR-005 applies
and no line is shown, which is the honest outcome for an hour that did not happen.

This is the same trap 004 documented for `current.time` (004 plan, "the one genuine design problem") and
the third feature in a row where the bare-local-string form matters. The rule that has held each time:
**never construct a `Date` from a provider string and compare it to the visitor's clock.** Here it is
easier than in 004 — the comparison needs only to find a matching string key, never to compute an
elapsed interval — so no offset arithmetic is required at all.
