# Implementation Plan: Current Conditions Panel

**Branch**: `004-current-conditions-panel` | **Date**: 2026-08-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-current-conditions-panel/spec.md`

## Summary

Add a non-interactive current-conditions panel above the 7-day bar: hero temperature, condition
sprite and name, feels-like, wind, precipitation and humidity, stamped with the observation's own
time. The page finally answers the question it exists to answer, before the visitor does anything.

The approach is again a strict extension of the static, client-side page. The eight current values
were **verified live** on the *same endpoint and host* the page already calls, so `current=` is
appended to the existing URL and the request count stays at one — which also keeps the deployed CSP
untouched (DC-001).

Three findings shaped the design more than anything in the spec:

1. **The model pin is compatible** (R1). This was the one blocking unknown: `models=gfs_seamless` is
   request-level and necessarily applies to the current block, and if it had returned nothing the
   feature could not be built as written. It returns a complete block with every field populated, and
   the values sit 0.2 °C from the unpinned default. DC-005 resolves in favour of keeping the pin.
2. **The observation is quantized to 15 minutes** (R2), so up to 15 minutes of age is inherent before
   the page's own retention adds anything. The spec's 20-minute freshness threshold would have fired
   for ~58% of the retention window, turning FR-011's notice into wallpaper. Amended to 30 minutes.
3. **The spec's fourth clarification rested on a false premise** (R4). It claimed precipitation
   probability was unavailable as a current value. It is available. The decision to exclude it stands
   — the real argument was always FR-013, not availability — but the stated reason was wrong and has
   been corrected.

The one genuine design problem is the observation timestamp. `current.time` arrives as a bare
wall-clock string in the provider's fixed offset, with no suffix — so computing its age by
constructing a `Date` is wrong by the visitor's own UTC offset, invisible in Central European Time
and hours off everywhere else. The age must be computed against `utc_offset_seconds` from the same
response (data-model §3). This is the third feature in a row where that string form has set a trap,
and the first where it affects arithmetic rather than only display.

## Technical Context

**Language/Version**: JavaScript (ES2022), native ES modules, no transpilation

**Primary Dependencies**: None. Zero runtime dependencies, zero build step — unchanged from 001/002/003.

**Storage**: `localStorage`, single record, TTL 30 min **unchanged**. Schema version 4 → 5 (data-model §5).

**Testing**: `node --test` over `tests/*.test.js`; pure modules only, no jsdom

**Target Platform**: Modern evergreen browsers, phone through desktop (320px–1920px)

**Deployment**: `public/` mirrored to S3, served via CloudFront, deployed by GitHub Actions on push to
`main`. No infrastructure change required — see Deployment Constraints.

**Performance Goals**: Panel readable within the existing first render; no new request, no timer, no
re-render on interaction (FR-021, SC-002)

**Constraints**: No server runtime; no framework; one API request per data load; `textContent` only,
never `innerHTML`; no new focus stops; no `aria-live` on the panel

**Scale/Scope**: One current record, 8 values; one page; 5 modules touched, 1 added, 2 sprites added

No `NEEDS CLARIFICATION` items remain. The spec carried none — its four open questions were settled
by decision at specification time — and the two technical risks it flagged for planning, current-block
availability under the model pin and observation lag, were both resolved empirically against the live
API (R1, R2).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Verdict | Evidence |
|---|---|---|
| **I. Minimal Viable First** | **Pass** | One increment, three prioritised independently-testable stories. FR-002 is a closed list of eight values, so the panel cannot quietly grow. Auto-refresh, trends, history and alerts are explicitly out of scope. The panel is inert — no controls, no state. |
| **II. Static-Site, Client-Side** | **Pass** | No server component. All work is in the browser against the same third-party API. `public/` stays static files only. |
| **III. Application Code Only** | **Pass** | Five app modules, one new module, two stylesheets, two sprites in `index.html`. No IaC or deployment config touched — DC-002/DC-003 hold by construction, and the two new sprites are authored source, not generated assets. |
| **IV. Cost-Conscious by Design** | **Pass** | Verified live: all eight values are `current=` fields on the *existing* request. Request count unchanged at one (FR-008). Retention unchanged at 30 min — the staleness question was answered by disclosure, not by fetching more often. Payload grows 468 B (+4.2%), which costs nothing hosted (DC-004). Net recurring cost delta: **zero**. |
| **V. Simplicity Over Abstraction** | **Pass** | No framework, no build step, no dependency. `format.js` needs **zero** new formatters (R7). `weather-codes.js` untouched. The staleness notice is fixed text, not a second relative-time formatter competing with the footer stamp. One new module, justified below. |

**Post-Phase-1 re-check**: unchanged, all five still pass. The design added no dependency, no server
surface, no request, no timer, and — as in 003 — no new formatter.

**On the one new module**: Principle V warns against premature abstraction, so `current.js` needs a
reason. It holds three pieces of logic that are wrong in an invisible way if they slip: the
provider-frame age calculation (correct in Budapest, wrong by hours elsewhere), the FR-011 threshold,
and the `isDay === false` night rule where `!isDay` would silently give every daylight-signal-less
reading a moon. `main.js` is documented as "orchestration only — no logic of its own" and `render.js`
is deliberately logic-free and untested; inlining these would leave the feature's only real logic in
the two files nobody tests. This is the identical argument made for `selection.js` in 002 and
`hours.js` in 003.

**Complexity Tracking**: not required — no violations to justify.

## Deployment Constraints

Read from `infra/` and `.github/workflows/deploy.yml` rather than assumed. **No infrastructure change
is required.** Three constraints bind implementation:

| ID | Constraint | Consequence if ignored |
|---|---|---|
| **DC-001** | Current data must come from the one host the CSP permits | Works locally, **fails silently in production** — blank page, console-only error |
| **DC-002** | No build step, no generated assets — including the two new sprites | Pipeline has no build stage; the deploy is a straight file mirror |
| **DC-003** | All new files under `public/` | The deploy trigger watches that path; work outside it ships nothing |

R1 confirms DC-001 is satisfied by construction: same endpoint, same host, one extra parameter.

**DC-005 is now closed.** The spec required planning to verify that the pinned model supplies a
current block, carries every FR-002 value, and how far behind the present it runs. All three were
measured (R1, R2, R3). The pin stays; the second-request escape hatch the spec forbade is not needed.

## Project Structure

### Documentation (this feature)

```text
specs/004-current-conditions-panel/
├── plan.md              # This file
├── spec.md              # Feature specification (4 decisions; 2 amended in planning)
├── research.md          # Phase 0 — R1–R10, all verified live 2026-08-04
├── data-model.md        # Phase 1 — CurrentConditions, extended ForecastSet, age arithmetic
├── quickstart.md        # Phase 1 — V1–V12 validation scenarios
├── contracts/
│   ├── open-meteo-current.md    # External — amends the 001/002/003 API contracts
│   └── internal-modules.md      # Internal — module signature delta
├── checklists/
│   └── requirements.md  # Spec quality checklist (16/16)
└── tasks.md             # NOT created by /speckit-plan — run /speckit-tasks
```

### Source Code (repository root)

```text
weather-app-project/
├── public/
│   ├── index.html                 # extend — 2 new <symbol> sprites (moon variants)
│   ├── scripts/
│   │   ├── weather-api.js         # extend — current= on the URL, currentFrom(), current on the set
│   │   ├── current.js             # NEW — observationAgeMs, isObservationStale, spriteForCurrent (pure)
│   │   ├── render.js              # extend — renderCurrent, fourth region from renderForecast
│   │   ├── main.js                # extend — one call in show()
│   │   ├── cache.js               # two constants — schema v4 → v5
│   │   ├── format.js              # UNCHANGED — all seven displayed values reuse existing formatters
│   │   ├── weather-codes.js       # UNCHANGED — night rule lives in current.js
│   │   ├── hours.js               # unchanged
│   │   └── selection.js           # unchanged
│   └── styles/
│       ├── layout.css             # extend — panel layout, hero temperature scale
│       ├── theme.css              # extend — s-moon palette class, panel/stale treatment
│       └── reset.css              # unchanged
└── tests/
    ├── current.test.js            # NEW
    ├── weather-api.test.js        # extend — current normalisation, 0-vs-null, is_day tri-state
    ├── cache.test.js              # extend — v5 constants, null-current entry survives
    ├── format.test.js             # unchanged
    ├── weather-codes.test.js      # unchanged
    ├── hours.test.js              # unchanged
    └── selection.test.js          # unchanged
```

**Structure Decision**: Keep the flat `public/scripts/` layout. This is one static page, and the
pure/impure seam from 001 is the only structure it needs. `current.js` sits on the pure side alongside
`format.js`, `weather-codes.js`, `selection.js` and `hours.js`. Unlike 002 and 003, `index.html` is
touched — but only to add two `<symbol>` definitions to the existing inline sprite block, which is
where every sprite already lives.

## Design decisions carried from Phase 0

The five that shape implementation most:

1. **Same request, same host** (R1) — eight `current=` fields on the existing URL, model pin intact.
   Satisfies FR-007, FR-008, Constitution IV and DC-001 in one move.
2. **Age in the provider's frame, never the visitor's** (R2, data-model §3) — convert via
   `utc_offset_seconds`; never build a `Date` from the bare string. The third feature to hit this trap
   and the first where it corrupts arithmetic rather than display.
3. **Temperature is the dividing line** (R10) — no current block or no temperature omits the whole
   panel; anything else degrades per-value to `–`. A hero-sized dash is worse than no panel.
4. **The night rule lives in `current.js`, not `weather-codes.js`** (R5) — that mapping is shared with
   three other surfaces that must keep daytime sprites. The substitution is a property of this panel.
5. **No new formatters, and a fixed-text staleness line** (R7) — `clockLabel` already accepts the ISO
   form, a fix made in 003. FR-011 requires stating that the reading is old, not by how much, so no
   second relative-time string competes with the footer's existing stamp.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Age computed in the visitor's timezone | **High** — the natural implementation is `new Date(current.time)`, and it is correct in Budapest | data-model §3 gives the exact conversion; internal contract forbids the naive form; `current.test.js` runs the case across offsets |
| Timestamp shows render time, not observation time | **High** — the easy mistake, and it defeats the whole feature | FR-006; quickstart V2 compares the rendered stamp against the stored value directly |
| `!isDay` instead of `isDay === false` | Medium — indistinguishable until the source omits `is_day` | Contract states the test explicitly; quickstart V4 step 4 forces the null case |
| Stale notice fires almost always | Medium — would have been certain at the spec's original 20 min | Measured (R2), threshold amended to 30 min, quickstart V3 checks both sides of the boundary |
| `0` rendered as "no data" | Medium — invisible in ordinary weather | `0`/`null` distinct throughout data-model §1; existing formatters already correct; quickstart V7 forces all four |
| A missing value backfilled from the forecast | Medium — genuinely tempting, and it silently breaks the panel's central claim | FR-013; `renderCurrent` receives no days at all; quickstart V8 |
| Midnight boundary in the age calculation | Low but invisible | `time` keeps its date part (data-model §1); `current.test.js` covers 23:50 read at 00:05 |
| Null-`current` cache entry rejected | Low | data-model §5 forbids extending `readEntry`; quickstart V12 step 4 |
| Panel announced on page load as a live region | Low | data-model §8: no `aria-live`; quickstart V11 step 5 |

## Spec amendments made during planning

Both follow the precedent set by 003's FR-024: verify against the live source, amend what the evidence
contradicts, preserve the intent.

**1. Freshness threshold: 20 → 30 minutes.** The observation is quantized to 15-minute steps, so up to
15 minutes of age is inherent before the page's retention adds anything. Measured against a mean
inherent lag of ~7.5 minutes, a 20-minute threshold fires once the saved copy passes ~12.5 minutes —
roughly 58% of the retention window. A notice that shows more often than not stops being read. At 30
minutes it fires for roughly the last quarter of the window, where the reading is genuinely old. The
requirement (FR-011) is unchanged; only the number in Assumptions moved, which is where the spec's own
checklist said it lived (R2).

**2. The precipitation-probability rationale was factually wrong.** The spec's fourth clarification
asserted the value could not be had as a current reading. Verified live: it **is** available and
returns a populated percentage. The claim is withdrawn. **The decision it supported does not change** —
a probability is a forecast quantity whatever block it appears in, and FR-013 forbids forecast values
in a panel labelled as observed. Availability made the exclusion easy; it was never the argument (R4).

Neither amendment changes a functional requirement, a success criterion, or the feature's scope.

## Phase status

- [x] Phase 0 — `research.md`, R1–R10; all unknowns resolved, R1–R6 verified against the live API
- [x] Phase 1 — `data-model.md`, `contracts/` (2 files), `quickstart.md` (V1–V12)
- [x] Constitution re-checked post-design — all five principles pass
- [x] DC-005 closed — the model pin is compatible; no second request needed
- [ ] Phase 2 — `tasks.md` via `/speckit-tasks` (not created by this command)
