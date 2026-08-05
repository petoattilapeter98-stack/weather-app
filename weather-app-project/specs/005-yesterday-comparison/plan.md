# Implementation Plan: Yesterday Comparison

**Branch**: `005-yesterday-comparison` | **Date**: 2026-08-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-yesterday-comparison/spec.md`

## Summary

Add one sentence to the current-conditions panel: how now compares with the same clock hour yesterday.
`&past_days=1` goes onto the existing URL, the previous day's matching temperature is extracted during
normalisation and carried as a single number, and the comparison is derived from it at render time. No
new request, no new host, no new module.

Three findings from Phase 0 shaped this more than anything in the spec.

1. **The seven-day window really does shift** (R1). `normalizeForecast` anchors on `daily.time[0]`, and
   `past_days=1` makes that row yesterday — verified: the daily block goes from 7 rows starting
   2026-08-05 to 8 rows starting 2026-08-04. Untouched, the bar would show yesterday through day six,
   mark yesterday as today, and drop the seventh day. The fix is to anchor on the provider's current
   date instead, which the codebase wanted anyway: nothing had ever asked the first row not to be today.
   The hourly side needs no change, because it indexes by date string rather than by position.

2. **The spec's premise was wrong, and the spec anticipated that** (R2). Yesterday's values are not
   measurements. Four models return four different temperatures — 38.7 °C to 39.8 °C — for the same past
   hour, which a measurement could not do. They are hindcasts. FR-020 fires: the line may not say
   "measured" or "observed".

3. **But the comparison is sound, for a reason that also unsettles feature 004** (R3). The `current`
   block is model-derived too — 38.6 °C to 39.8 °C across the same four models for a single present
   instant. Both sides of the comparison therefore come from the same model, in the same response, for
   the same location, which makes their difference a coherent quantity rather than a mix of instrument
   and model. The cost of that reassurance is that **004's description of its panel as observed
   conditions is imprecise**. Correcting 004 is out of scope here and has not been done; it is recorded
   in R3 and raised for a decision. This feature simply declines to borrow the vocabulary.

The one real design choice was which parameter to send. `past_hours=24&forecast_hours=168` leaves the
daily block untouched for slightly fewer bytes and would have avoided finding (1) entirely — it was
measured, not dismissed, and rejected because it converts the hourly array from whole calendar days into
a rolling window governed by two interacting parameters, which is a silent break of an assumption the
whole codebase rests on (R4).

## Technical Context

**Language/Version**: JavaScript (ES2022), native ES modules, no transpilation

**Primary Dependencies**: None. Zero runtime dependencies, zero build step — unchanged from 001–004.

**Storage**: `localStorage`, single record, TTL 30 min **unchanged**. Schema version 5 → 6 (data-model §4).

**Testing**: `node --test` over `tests/*.test.js`; pure modules only, no jsdom

**Target Platform**: Modern evergreen browsers, phone through desktop (320px–1920px)

**Deployment**: `public/` mirrored to S3, served via CloudFront, deployed by GitHub Actions on push to
`main`. No infrastructure change required — see Deployment Constraints.

**Performance Goals**: Line readable in the existing first render; no new request, no timer, no re-render
on interaction (FR-019, SC-002)

**Constraints**: No server runtime; no framework; one API request per data load; `textContent` only,
never `innerHTML`; no new focus stops; payload +12% (11,573 → 12,979 bytes, measured)

**Scale/Scope**: One extra number carried per page load; 4 modules touched, 0 added, 0 sprites

No `NEEDS CLARIFICATION` items remain. The spec carried none — its five open questions were settled by
decision at specification time — and both technical risks it flagged for planning were resolved
empirically against the live API (R1, R2), with one of them overturning a premise in the spec's own
input and one clarification amended as a result (R5).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Verdict | Evidence |
|---|---|---|
| **I. Minimal Viable First** | **Pass** | One sentence, one comparison, one quantity. Temperature only; no feels-like, no wind, no condition. Out of Scope closes off every adjacent baseline (last week, seasonal normal, yesterday's high) and every adjacent surface (detail table, hourly strip). The line is inert — no controls, no state. |
| **II. Static-Site, Client-Side** | **Pass** | No server component. One extra query parameter on the same browser-side request to the same third-party API. `public/` stays static files only. |
| **III. Application Code Only** | **Pass** | Four app modules and two stylesheets. No IaC or deployment config touched — DC-002/DC-003 hold by construction, and no asset is added at all. |
| **IV. Cost-Conscious by Design** | **Pass** | Verified live: the previous day rides the *existing* request as one parameter. Request count unchanged at one (FR-009). Retention unchanged at 30 min. Payload grows 1,406 B (+12%), measured, which costs nothing hosted — the browser calls the provider directly, so that response never transits the CDN or the bucket (DC-004). Net recurring cost delta: **zero**. |
| **V. Simplicity Over Abstraction** | **Pass** | No framework, no build step, no dependency, **no new module**. The comparison logic joins `current.js`, which already exists for exactly this panel's pure logic. One new formatter in `format.js`, justified below. |

**Post-Phase-1 re-check**: unchanged, all five still pass. The design added no dependency, no server
surface, no request, no timer, no module, and no sprite.

**On the one new formatter**: 004 needed zero, and that is the bar. `comparisonLabel` earns its place
because it produces a kind of string the file does not yet contain — a sentence whose grammar varies by
case ("1° warmer than at this time yesterday" / "About the same as yesterday"), rather than a value with
a unit suffix. Assembling it in `render.js` instead would put the feature's only user-visible text in the
one module that is deliberately logic-free and untested, and its three branches are precisely what wants
a test. This is the same argument that put `temperatureLabel` in `format.js` rather than inline.

**On not adding a module**: `current.js` was justified in 004 as the home for pure logic belonging to
this panel. The comparison is pure logic belonging to this panel. A `comparison.js` holding two functions
would be an abstraction created by filing rather than by need — Principle V's explicit warning.

**Complexity Tracking**: not required — no violations to justify.

## Deployment Constraints

Read from `infra/` and `.github/workflows/deploy.yml` rather than assumed. **No infrastructure change is
required.** Three constraints bind implementation:

| ID | Constraint | Consequence if ignored |
|---|---|---|
| **DC-001** | Yesterday's value must come from the one host the CSP permits | Works locally, **fails silently in production** — the obvious wrong turn here is an observations archive on a different host (R2) |
| **DC-002** | No build step, no generated assets | Pipeline has no build stage; the deploy is a straight file mirror |
| **DC-003** | All new files under `public/` | The deploy trigger watches that path; work outside it ships nothing |

R4 confirms DC-001 is satisfied by construction: same endpoint, same host, one extra parameter.

**DC-005 is now closed.** Both verifications the spec demanded were performed against the live source and
recorded in `research.md`:

- *Are the previous day's values observations or hindcast?* **Hindcast** (R2). FR-020 fires; the wording
  stays neutral. The escape hatch the spec forbade — a second request to another source — is not taken,
  and R2 records why it could not have been.
- *Does requesting a previous day change the shape of the response?* **Yes, exactly as feared** (R1). The
  seven-day window is re-anchored so FR-012 holds.

**One item is escalated rather than closed**: R3's finding that feature 004's "observed conditions"
framing does not survive the same test. It changes nothing in this feature's code and is out of its
scope, but it should not sit undecided in a research file — see the completion report.

## Project Structure

### Documentation (this feature)

```text
specs/005-yesterday-comparison/
├── plan.md              # This file
├── spec.md              # Feature specification (5 decisions; 1 amended in planning — R5)
├── research.md          # Phase 0 — R1–R6, all verified live 2026-08-05
├── data-model.md        # Phase 1 — the carried baseline, the derived comparison, schema v6
├── quickstart.md        # Phase 1 — V1–V12 validation scenarios
├── contracts/
│   ├── open-meteo-past-day.md   # External — amends the 001–004 API contracts
│   └── internal-modules.md      # Internal — module signature delta
├── checklists/
│   └── requirements.md  # Spec quality checklist (16/16)
└── tasks.md             # NOT created by /speckit-plan — run /speckit-tasks
```

### Source Code (repository root)

```text
weather-app-project/
├── public/
│   ├── index.html                 # UNCHANGED — no new sprite, no new markup anchor
│   ├── scripts/
│   │   ├── weather-api.js         # extend — past_days=1 on the URL, re-anchor the day walk,
│   │   │                          #          previousTemperature on CurrentConditions
│   │   ├── current.js             # extend — temperatureComparison() (pure)
│   │   ├── format.js              # extend — comparisonLabel() (pure)
│   │   ├── render.js              # extend — one element inside renderCurrent
│   │   ├── cache.js               # two constants — schema v5 → v6
│   │   ├── main.js                # UNCHANGED — renderCurrent already receives what it needs
│   │   ├── weather-codes.js       # unchanged
│   │   ├── hours.js               # unchanged
│   │   └── selection.js           # unchanged
│   └── styles/
│       ├── layout.css             # extend — the line's placement under the hero temperature
│       ├── theme.css              # extend — subdued treatment, no new colour
│       └── reset.css              # unchanged
└── tests/
    ├── current.test.js            # extend — temperatureComparison
    ├── format.test.js             # extend — comparisonLabel
    ├── weather-api.test.js        # extend — re-anchoring, previousTemperature extraction
    ├── cache.test.js              # extend — v5 record rejected
    ├── hours.test.js              # unchanged
    ├── selection.test.js          # unchanged
    └── weather-codes.test.js      # unchanged
```

**Structure Decision**: Unchanged from 001–004. A flat `public/scripts/` of single-purpose ES modules,
pure logic separated from DOM and network so it is testable under plain `node --test`. This feature adds
nothing to the structure — it extends four existing modules and adds no file to `public/`.

## Design Notes

### The re-anchoring (R1, FR-012)

`normalizeForecast` currently derives its start date from the payload:

```js
const startMs = toUtcMs(daily.time[0]);   // weather-api.js:357
```

It becomes a three-step resolution, most authoritative first, so the walk always begins on the day the
provider considers current:

1. `current.time`'s date part, when the current block carried a usable stamp — the provider's own
   statement of now, in its own frame.
2. Otherwise the date of `fetchedAtMs` shifted by `utc_offset_seconds` from the same response — the same
   frame, reconstructed.
3. Otherwise `daily.time[0]`, preserving today's behaviour exactly when neither is available.

Step 3 is a genuine fallback, not a shrug: a payload with no current block and no offset is the shape
001's padding and truncation rules already handle, and this feature must not make that case worse than it
is today. Steps 1 and 2 cover every response the live endpoint actually returns.

The existing `indexByDate` lookup and placeholder padding then work unchanged — a start date the payload
does not contain pads exactly as a gap already does.

### Where each piece of logic lives

| Concern | Home | Why there |
|---|---|---|
| Which hour is the baseline | `weather-api.js` (normalisation) | The only place yesterday's hourly records are in hand; they are discarded immediately after |
| Whether the difference is worth stating | `current.js` (pure) | Panel logic, testable, alongside the staleness rule that answers the same shape of question |
| What the sentence says | `format.js` (pure) | Every other display string lives there, and the three grammatical cases want tests |
| Putting it on the page | `render.js` | Logic-free by design; receives a finished string or `null` |

`main.js` is untouched: `renderCurrent` already receives the whole `CurrentConditions`, and the baseline
rides on it.

### Rounding, and the one arithmetic trap

The difference is rounded **once**, at the end: from `current − previous`, not from rounded operands.
Rounding each temperature first and subtracting disagrees with rounding the difference — 39.4 and 38.6
round to 39 and 39, a difference of 0, while 39.4 − 38.6 = 0.8 rounds to 1. Only rounding last preserves
FR-004's guarantee that "about the same" means exactly "less than half a degree of difference", and only
rounding last keeps SC-003 true.

`Math.round` on a negative half is the second trap — `Math.round(-0.5)` is `-0`, not `-1`. `-0` renders as
`"0"`, so a signed round would let a direction word reach the label with a zero magnitude attached:
"0° colder than at this time yesterday", the exact sentence FR-004 exists to prevent. The comparison
therefore derives magnitude and direction separately, rounding `Math.abs(delta)` and taking the direction
from the sign of the raw difference.

## Phase 0 Output

[`research.md`](./research.md) — R1 the window shift, R2 hindcast not measurement, R3 the current block is
model-derived too, R4 parameter choice with all four candidates measured, R5 the matching-hour rule
(amends the spec), R6 clock changes.

## Phase 1 Output

- [`data-model.md`](./data-model.md) — the carried baseline, the derived comparison, schema v5 → v6
- [`contracts/open-meteo-past-day.md`](./contracts/open-meteo-past-day.md) — external API delta
- [`contracts/internal-modules.md`](./contracts/internal-modules.md) — module signature delta
- [`quickstart.md`](./quickstart.md) — V1–V12 validation scenarios
