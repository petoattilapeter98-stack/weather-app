# Implementation Plan: Hourly Detail for the Selected Day

**Branch**: `003-hourly-forecast-detail` | **Date**: 2026-08-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-hourly-forecast-detail/spec.md`

## Summary

Extend the selected-day detail with an hour-by-hour strip: one compact tile per hour carrying four
values, and a panel below it showing the full nine values for one chosen hour. The chosen hour
carries across day switches, so comparing "Saturday at 16:00 versus Sunday at 16:00" costs one click
per day.

The approach is again a strict extension of the static, client-side page. All nine hourly values
were **verified live** to exist on the *same endpoint and host* the page already calls, so `hourly=`
is added to the existing URL and the request count stays at one — which also keeps the deployed
CSP untouched (DC-001).

Two findings shaped the design more than anything in the spec:

1. **The source does not model clock changes.** It returns a fixed-offset 24-hour grid, never 23 or
   25 hours. FR-024 asked for something unobtainable and has been amended; the limitation is
   recorded as DC-005 (research R2).
2. **The payload concern was unfounded.** Measured at 11 KB against 1.5 KB — 7× more, and still
   negligible. What looked like a trade to weigh is not one (research R6).

The one genuine design problem is scrolling. FR-011 wants the chosen hour brought into view when a
day is selected; FR-013 forbids the page moving when an hour is chosen. `scrollIntoView` cannot
satisfy both, because it walks every scrollable ancestor. Setting the strip's own `scrollLeft`
satisfies both trivially (research R7).

## Technical Context

**Language/Version**: JavaScript (ES2022), native ES modules, no transpilation

**Primary Dependencies**: None. Zero runtime dependencies, zero build step — unchanged from 001/002.

**Storage**: `localStorage`, single record, TTL 30 min. Schema version 2 → 3 (data-model §5).

**Testing**: `node --test` over `tests/*.test.js`; pure modules only, no jsdom

**Target Platform**: Modern evergreen browsers, phone through desktop (320px–1920px)

**Deployment**: `public/` mirrored to S3, served via CloudFront, deployed by GitHub Actions on push
to `main`. No infrastructure change required by this feature — see Deployment Constraints below.

**Performance Goals**: Hour or day change → visible update under 100 ms with no loading state
(SC-002); zero additional network requests per interaction (SC-003)

**Constraints**: No server runtime; no framework; one API request per data load; `textContent` only,
never `innerHTML`; must honour `prefers-reduced-motion`; must not scroll the page on hour choice

**Scale/Scope**: 7 days × 24 hours = 168 hourly records, 9 values each; one page; 5 modules touched,
1 added

No `NEEDS CLARIFICATION` items remain. The four spec ambiguities were settled in `/speckit-clarify`,
and the two open technical risks — hourly field availability and clock-change behaviour — were both
resolved empirically against the live API in research R1 and R2.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Verdict | Evidence |
|---|---|---|
| **I. Minimal Viable First** | **Pass** | One increment, three prioritised independently-testable stories. FR-003 (four values per tile) and FR-007 (nine in the panel) are both closed lists, so neither surface can quietly grow. Sub-hourly, charts, and alerts are explicitly out of scope. |
| **II. Static-Site, Client-Side** | **Pass** | No server component. All work is in the browser against the same third-party API. `public/` stays static files only. |
| **III. Application Code Only** | **Pass** | Five app modules, two stylesheets, one new module. No IaC or deployment config is touched — verified by reading `infra/` and `deploy.yml` rather than assuming. |
| **IV. Cost-Conscious by Design** | **Pass** | Verified live: all nine values are hourly fields on the *existing* request. Interactions make no request at all (FR-014). Cache TTL unchanged. Net recurring cost delta: **zero**. Payload grows 1.5 KB → 11 KB, which costs nothing hosted (DC-004). |
| **V. Simplicity Over Abstraction** | **Pass** | No framework, no build step, no dependency. `format.js` needs **zero** new formatters (research R5). Plain `<button>` tiles and a real `<a>` skip link chosen over a roving-tabindex ARIA widget. One new module, justified below. |

**Post-Phase-1 re-check**: unchanged, all five still pass. The design added no dependency, no server
surface, no request, and — the mild surprise — no new formatter.

**On the one new module**: Principle V warns against premature abstraction, so `hours.js` needs a
reason. `resolveChosenHour` is branching logic with three fallbacks and a tie-break rule
(data-model §4); `currentHourLabel` is arithmetic that is wrong in an invisible way if the offset
handling slips. `main.js` is documented as "orchestration only — no logic of its own", and the
project's tested seam is its pure modules. This mirrors exactly the argument made for `selection.js`
in 002, and the same judgement holds: inlining it would not violate the constitution, it would just
leave the feature's only real logic untested.

**Complexity Tracking**: not required — no violations to justify.

## Deployment Constraints

Read from `infra/` and `.github/workflows/deploy.yml` rather than assumed. **No infrastructure
change is required.** Three constraints bind implementation:

| ID | Constraint | Consequence if ignored |
|---|---|---|
| **DC-001** | Hourly data must come from the one host the CSP permits | Works locally, **fails silently in production** — blank forecast, console-only error |
| **DC-002** | No build step, no generated assets | Pipeline has no build stage; the deploy is a straight file mirror |
| **DC-003** | All new files under `public/` | The deploy trigger watches that path; work outside it ships nothing |

R1 confirms DC-001 is satisfied by construction: same endpoint, same host, one extra parameter.

DC-005 (fixed-offset hour labels near clock changes) is an accepted limitation, not a constraint on
implementation.

## Project Structure

### Documentation (this feature)

```text
specs/003-hourly-forecast-detail/
├── plan.md              # This file
├── spec.md              # Feature specification (4 clarifications + FR-024 amended in planning)
├── research.md          # Phase 0 — R1–R9
├── data-model.md        # Phase 1 — HourlyForecast, extended DailyForecast/ForecastSet, hours.js
├── quickstart.md        # Phase 1 — V1–V12 validation scenarios
├── contracts/
│   ├── open-meteo-hourly-fields.md   # External — amends the 002 API contract
│   └── internal-modules.md           # Internal — module signature delta
├── checklists/
│   └── requirements.md  # Spec quality checklist (16/16)
└── tasks.md             # NOT created by /speckit-plan — run /speckit-tasks
```

### Source Code (repository root)

```text
weather-app-project/
├── public/
│   ├── index.html                 # unchanged — the strip is built by render.js
│   ├── scripts/
│   │   ├── weather-api.js         # extend — hourly= on the URL, grouping, offset echo
│   │   ├── hours.js               # NEW — hoursForDay, currentHourLabel, resolveChosenHour (pure)
│   │   ├── render.js              # extend — renderHours, renderHourDetail, markChosenHour
│   │   ├── main.js                # extend — chosenHour state, second delegated listener
│   │   ├── cache.js               # two constants — schema v2 → v3
│   │   ├── format.js              # UNCHANGED — all nine values reuse existing formatters
│   │   └── weather-codes.js       # unchanged
│   └── styles/
│       ├── layout.css             # extend — strip, tiles, hour panel, skip link
│       ├── theme.css              # extend — chosen/past tile treatment, focus ring
│       └── reset.css              # unchanged
└── tests/
    ├── hours.test.js              # NEW
    ├── weather-api.test.js        # extend — grouping, missing hourly, 0-vs-null, offset
    ├── cache.test.js              # extend — v3 constants
    ├── format.test.js             # unchanged
    └── weather-codes.test.js      # unchanged
```

**Structure Decision**: Keep the flat `public/scripts/` layout. This is one static page, and the
pure/impure seam from 001 is the only structure it needs. `hours.js` sits on the pure side alongside
`format.js`, `weather-codes.js`, and `selection.js`. `index.html` stays untouched, as it did in 002 —
everything new is rendered by `render.js`.

## Design decisions carried from Phase 0

The five that shape implementation most:

1. **Same request, same host** (R1) — nine `hourly=` fields on the existing URL. Satisfies FR-014,
   Constitution IV, and DC-001 in one move.
2. **Group by date prefix, never slice by 24** (R2, R3) — the source's 24-hour grid is an
   observation, not a guarantee. Grouping costs the same and cannot misalign.
3. **Container `scrollLeft`, never `scrollIntoView`** (R7) — the only way FR-011 and FR-013 stop
   competing. Focus-driven scrolling (FR-018) then comes free from the browser. Paired with a
   fixed-height hour panel (R7a), without which the page can still shift with no scroll call made.
4. **Rebuild only what changed** (R8) — day selection rebuilds the strip; hour choice rebuilds the
   panel alone and moves the tile marking by attribute. Extends 002's `markSelected` pattern one
   level rather than inventing a new one.
5. **No new formatters** (R5) — the hourly values are the same quantities in the same units, so the
   `0`-versus-`null` discipline is inherited rather than re-implemented.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Page scrolls on hour choice | **Medium** — the natural implementation is `scrollIntoView`, and it is wrong here | R7 makes the rule explicit; internal contract forbids it; quickstart V4 tests the symptom directly |
| Page shifts from a panel that changes height | Medium — invisible unless tested near the page bottom with a long condition string | R7a: `min-height` on the hour panel; contract states it; quickstart V4 step 3 forces the case |
| `0` rendered as "no data" | Medium — invisible in ordinary weather | `0` and `null` distinct throughout data-model §1; existing formatters already correct; quickstart V10 forces the boundary |
| Six tiles do not fit at 320px | Medium | 288px of usable width ÷ 6 ≈ 48px per tile; hour label uses the narrow `--mono` face, not the wide pixel face; quickstart V8 measures it |
| Focus lost when the strip rebuilds | Low if R8 is followed | Contract forbids `renderHours` on hour change; quickstart V6 exercises keyboard flow |
| Stale v2 cache serves empty strips | Low | Schema bump to v3; quickstart V12 checks the key and that a v2 entry is ignored |
| Hour labels off by one after a clock change | **Certain, twice a year** | Accepted and documented (DC-005, R2). Correcting it costs timezone arithmetic the codebase deliberately avoids |

## Spec amendment made during planning

**FR-024** originally required 23 or 25 hours on clock-change days, with a repeated hour shown twice.
Verified against the live source in both transition directions: it returns a uniform 24-hour grid at
a fixed UTC offset, with no repeated timestamps. The requirement was unimplementable as written.

It now requires the system to render exactly the hours the source supplies, whatever their number —
which preserves the intent (never pad, never truncate, never invent) while being achievable. The
user-visible consequence is recorded as DC-005, and the affected edge case, SC-004, and the Key
Entities entry were updated to match.

## Phase status

- [x] Phase 0 — `research.md`, R1–R9; all unknowns resolved, R1/R2/R6 verified against the live API
- [x] Phase 1 — `data-model.md`, `contracts/` (2 files), `quickstart.md` (V1–V12)
- [x] Constitution re-checked post-design — all five principles pass
- [ ] Phase 2 — `tasks.md` via `/speckit-tasks` (not created by this command)
