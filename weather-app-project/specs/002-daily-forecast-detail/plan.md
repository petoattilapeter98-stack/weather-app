# Implementation Plan: Selected-Day Detailed Forecast

**Branch**: `001-tata-weather-forecast` | **Date**: 2026-07-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-daily-forecast-detail/spec.md`

> Note on the branch name: git is on `001-tata-weather-forecast`. The Spec Kit scripts report
> `002-daily-forecast-detail` because they read `.specify/feature.json`, not git. No feature branch
> was created — there is no `before_specify` hook configured in this repo.

## Summary

Make each of the seven forecast days selectable, and show a nine-row detail table below the bar for
the selected day. Today is pre-selected on load.

The approach is a strict extension of the existing static, client-side page. The nine detail values
were **verified live** to exist as *daily* fields on Open-Meteo, so they ride along in the request
the page already makes — `daily=` grows from 3 fields to 12 and the request count stays at one. The
one genuine design problem is that `render.js` currently replaces the whole root on every call,
which would destroy keyboard focus on each selection; the plan splits rendering so the bar is built
once and only the detail region is replaced.

## Technical Context

**Language/Version**: JavaScript (ES2022), native ES modules, no transpilation

**Primary Dependencies**: None. Zero runtime dependencies, zero build step — unchanged from 001.

**Storage**: `localStorage`, single record, TTL 30 min. Schema version 1 → 2 (research R6).

**Testing**: `node --test` over `tests/*.test.js`; pure modules only, no jsdom

**Target Platform**: Modern evergreen browsers, phone through desktop (320px–1920px)

**Project Type**: Static single-page site, client-side only

**Performance Goals**: Selection→table update under 100 ms with no loading state (SC-002); zero
additional network requests per selection (SC-003)

**Constraints**: No server runtime; no framework; one API request per data load; `textContent` only,
never `innerHTML`; must honour `prefers-reduced-motion`

**Scale/Scope**: 7 days, 9 values each, one page, ~6 modules touched and 1 added

No `NEEDS CLARIFICATION` items remain — the four spec ambiguities were settled in `/speckit-clarify`
and the one open technical risk (daily-vs-hourly field availability) was resolved empirically in
research R1.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Verdict | Evidence |
|---|---|---|
| **I. Minimal Viable First** | **Pass** | One increment; three prioritised, independently testable stories. Hourly breakdown explicitly deferred (spec Out of Scope). FR-007 is a closed nine-value list, so the table cannot quietly grow. |
| **II. Static-Site, Client-Side** | **Pass** | No server component. All work happens in the browser against a third-party API. `public/` stays static files only. |
| **III. Application Code Only** | **Pass** | Six app modules and two stylesheets. No IaC, no deployment config, no cloud SDK. |
| **IV. Cost-Conscious by Design** | **Pass** | Verified live: all nine values are daily fields in the *existing* request. Selecting a day makes no request at all (FR-010). Cache TTL unchanged at 30 min. Net recurring cost delta: **zero**. |
| **V. Simplicity Over Abstraction** | **Pass** | No framework, no build step, no new dependency. Plain `<button>` + `aria-current` chosen over the heavier `tablist` pattern (research R3). One new module, `selection.js`, justified below. |

**Post-Phase-1 re-check**: unchanged, all five still pass. The design added no dependency, no server
surface, and no request.

**On the one new module**: Principle V warns against premature abstraction, so `selection.js` needs
a reason. FR-015 is branching logic with an edge case (keep the visitor's day across a refresh;
fall back to today when it rolls out of the set). `main.js` is documented as "orchestration only —
no logic of its own", and the project's tested seam is its pure modules. Putting a ten-line total
function behind a unit test is cheaper than leaving an untested rollover rule inside the one module
deliberately kept logic-free. This is a judgement call, not a requirement — inlining it in
`main.js` would not violate the constitution, it would just leave the rule untested.

**Complexity Tracking**: not required — no violations to justify.

## Project Structure

### Documentation (this feature)

```text
specs/002-daily-forecast-detail/
├── plan.md              # This file
├── spec.md              # Feature specification (4 clarifications integrated)
├── research.md          # Phase 0 — R1–R8
├── data-model.md        # Phase 1 — DailyDetail, extended DailyForecast, Selection
├── quickstart.md        # Phase 1 — V1–V10 validation scenarios
├── contracts/
│   ├── open-meteo-detail-fields.md   # External — amends the 001 API contract
│   └── internal-modules.md           # Internal — module signature delta
├── checklists/
│   └── requirements.md  # Spec quality checklist (16/16)
└── tasks.md             # NOT created by /speckit-plan — run /speckit-tasks
```

### Source Code (repository root)

```text
public/
├── index.html                 # unchanged — the detail region is built by render.js
├── scripts/
│   ├── weather-api.js         # extend — 9 fields on the URL, detail extraction
│   ├── format.js              # extend — 6 new pure formatters
│   ├── selection.js           # NEW — resolveSelectedDate (pure)
│   ├── render.js              # extend — day buttons, renderDetail, split rendering
│   ├── main.js                # extend — selection state, delegated listener, scroll
│   ├── cache.js               # two constants — schema v1 → v2
│   └── weather-codes.js       # unchanged
└── styles/
    ├── layout.css             # extend — detail table, stacked-mobile behaviour
    ├── theme.css              # extend — selected-day indication, focus ring
    └── reset.css              # unchanged

tests/
├── selection.test.js          # NEW
├── format.test.js             # extend — 6 formatters, 0-vs-null boundary
├── weather-api.test.js        # extend — detail extraction, nulls, placeholders
├── cache.test.js              # extend — version constants
└── weather-codes.test.js      # unchanged
```

**Structure Decision**: Keep the existing flat `public/scripts/` layout — this is a single static
page, and the pure/impure module seam established in 001 is the only structure it needs. The one
addition, `selection.js`, sits on the pure side alongside `format.js` and `weather-codes.js`.

## Design decisions carried from Phase 0

The four that shape implementation most:

1. **Split rendering** (R2) — `renderForecast` builds the bar once; `renderDetail` replaces only the
   detail region. Re-rendering the bar on selection would drop keyboard focus and fail FR-013.
2. **Plain buttons, not a tablist** (R3) — `aria-current` for selection, `aria-live="polite"` on the
   panel. Full keyboard support with no roving-tabindex machinery. Also makes FR-011 fall out for
   free, since an unavailable day stays a real focusable button rather than a skipped `disabled` one.
3. **Cache version bump** (R6) — v1 entries lack `detail`; without the bump, returning visitors
   would see nine dashes for up to 30 minutes. Bumping reuses the discard-and-refetch mechanism
   `cache.js` was built around, so no migration code exists.
4. **`scrollIntoView({ block: 'nearest' })`** (R7) — a no-op when the table is already visible, so
   only stacked mobile actually scrolls. Fires on visitor selection only, never on initial load.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| `0` rendered as "no data" | **Medium** — the most likely bug here | `0` and `null` are distinct throughout data-model §1; every formatter has an explicit `0` test; quickstart V7 checks it directly |
| Focus lost on selection | Medium if R2 is ignored | Contract forbids `renderDetail` from rebuilding buttons; quickstart V4 step 4 tests it explicitly |
| Sunrise shifted by timezone | Low | `clockLabel` slices the string, never parses a `Date` (R5) — the same trap `format.js` already documents for calendar dates |
| Nine rows crowd a 320px screen | Low | FR-007 is closed at nine; quickstart V5 validates at 320px |

## Phase status

- [x] Phase 0 — `research.md`, R1–R8, all unknowns resolved (R1 verified against the live API)
- [x] Phase 1 — `data-model.md`, `contracts/` (2 files), `quickstart.md` (V1–V10)
- [x] Constitution re-checked post-design — all five principles pass
- [ ] Phase 2 — `tasks.md` via `/speckit-tasks` (not created by this command)
