---

description: "Task list for 003-hourly-forecast-detail"
---

# Tasks: Hourly Detail for the Selected Day

**Input**: Design documents from `/specs/003-hourly-forecast-detail/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Included for the pure modules only, matching the project's existing boundary —
`node --test` over logic that touches neither DOM nor network. `render.js` and `main.js` stay
covered by `quickstart.md` scenarios rather than unit tests.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Exact file paths are given in every task

## Path Conventions

Single static page. Application code lives in `weather-app-project/public/`, tests in
`weather-app-project/tests/`. Paths below are relative to `weather-app-project/`.

**DC-003**: every new file must land under `public/` — that is the path the deploy trigger watches
and the mirror copies. Work outside it ships nothing.

---

## Phase 1: Setup

**Purpose**: Establish a known-good baseline before touching anything

- [X] T001 Run `npm test` and confirm all existing suites pass, so later failures are attributable to this feature
- [X] T002 [P] Capture a live Open-Meteo response using the `hourly=` URL from `specs/003-hourly-forecast-detail/contracts/open-meteo-hourly-fields.md` and keep it to hand as the shape reference for test fixtures — confirm 168 entries, `utc_offset_seconds`, and the `YYYY-MM-DDTHH:MM` time format

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Get 168 hourly records into the data model and the selection rules under test. Every user story reads from this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete — there is nothing to render without it.

### Tests

- [X] T003 [P] Create `tests/hours.test.js` covering all three functions per data-model §4: `hoursForDay` returns `[]` for a missing/empty/non-array `hours`; `currentHourLabel` derives `HH:00` from `nowMs + utcOffsetSeconds` and returns `null` for a non-finite offset; `resolveChosenHour` keeps a present `previousLabel`, falls back to the **nearest** hour when absent with ties breaking to the **earlier** hour, falls back to `fallbackLabel` then to the first hour, and **never returns a label absent from `hours`**
- [X] T004 [P] Add hourly cases to `tests/weather-api.test.js`: hours grouped by `YYYY-MM-DD` prefix (never by slicing fixed 24s); a day with no matching hours gets `[]`; `hourly` absent entirely still yields seven days with `hours: []` and **does not throw**; individual `null` values normalise per-field; `0` is preserved as `0` for `precipitation`, `precipitation_probability` and `wind_speed_10m`; `utcOffsetSeconds` echoed, `null` when absent
- [X] T005 [P] Add cache cases to `tests/cache.test.js`: `SCHEMA_VERSION` is `3`, `CACHE_KEY` is `tata-weather-forecast-v3`, and a stored v2 entry is rejected by `readEntry` rather than returned

### Implementation

- [X] T006 Extend `FORECAST_URL` in `public/scripts/weather-api.js` with the nine `hourly=` fields listed in `contracts/open-meteo-hourly-fields.md`. `daily=` and every other parameter are unchanged. **The host must not change** — DC-001
- [X] T007 Add hourly extraction to `normalizeForecast` in `public/scripts/weather-api.js` per data-model §1–§3: build a `Map` keyed by the `YYYY-MM-DD` prefix of `hourly.time`, attach each day its own array during the existing seven-day walk, reduce each time to `HH:MM` by **slicing** (never constructing a `Date`), reuse `elementAt`/`numberOrNull` per field, and echo `utc_offset_seconds` as `utcOffsetSeconds`. A missing or malformed `hourly` yields `hours: []` on every day and must **not** fail the request
- [X] T008 [P] Create `public/scripts/hours.js` per `contracts/internal-modules.md` — `hoursForDay`, `currentHourLabel`, `resolveChosenHour`. Pure: imports nothing, touches no DOM, never throws, and does not read `Date.now()` internally
- [X] T009 [P] Bump `SCHEMA_VERSION` to `3` and `CACHE_KEY` to `tata-weather-forecast-v3` in `public/scripts/cache.js` — two constants only, no logic change and no migration code (data-model §5)

**Checkpoint**: `npm test` green. Every day in a `ForecastSet` now carries an `hours` array. Nothing is visible on the page yet.

---

## Phase 3: User Story 1 - See how the day unfolds, at a glance (Priority: P1) 🎯 MVP

**Goal**: A compact hour-by-hour strip below the daily table, showing the whole selected day as a scannable timeline.

**Independent Test**: Select any day and confirm a strip of hour tiles appears below the detail table, each showing exactly four values, with today opening on the current hour and past hours dimmed — with no hour ever being clicked.

### Implementation

- [X] T010 [US1] Change `renderForecast` in `public/scripts/render.js` to return `{ detailEl, hoursEl, hourDetailEl }` instead of the bare detail element, and to build the containers in the fixed DOM order: notice → bar → daily detail → skip-link slot → hourly strip → hour panel → freshness. Update the single caller in `public/scripts/main.js` to destructure the result
- [X] T011 [US1] Add `renderHours(hoursEl, day, chosenLabel, nowLabel)` to `public/scripts/render.js`: one `<button class="hour" data-hour="HH:MM">` per entry in `day.hours`, each carrying **exactly the four FR-003 values** — hour, sprite, temperature, rain chance. Add the `hour--past` class when `day.isToday` and the label is before `nowLabel` (FR-012, tiles stay enabled and focusable). Render the "no hourly forecast for this day" message when `day.hours` is empty, leaving the daily table untouched (FR-017). `textContent` only, never `innerHTML`
- [X] T012 [US1] Add strip repositioning to `public/scripts/render.js`: set the **container's own** `scrollLeft` via `hoursEl.scrollTo({ left, behavior })` to bring a target hour into view. **Must not call `scrollIntoView` on a tile** — it walks every scrollable ancestor and scrolls the page, which FR-013 forbids (research R7)
- [X] T013 [US1] Wire the strip in `public/scripts/main.js`: derive `nowLabel` via `currentHourLabel(Date.now(), forecastSet.utcOffsetSeconds)`, call `renderHours` inside the existing `show()` and in the day-click handler, and reposition the strip to the current hour on day selection only (FR-011). Issue **no network request** on any interaction (FR-014)
- [X] T014 [P] [US1] Add strip layout to `public/styles/layout.css`: `.hours` as a flex row with `overflow-x: auto`, tiles at `flex: 0 0 3rem` so **at least 6 are visible at 320px** (SC-010), the hour label in the narrow `--mono` face so `16:00` fits unabbreviated (VS-005), and a visible affordance that more hours exist beyond the edge (VS-006)
- [X] T015 [P] [US1] Add strip theming to `public/styles/theme.css`: chunky pixel tile borders in the existing palette, and past-hour de-emphasis that survives greyscale — reduced opacity plus a second non-colour cue (VS-004)

**Checkpoint**: The page shows today's hourly strip on load, opening at the current hour with the past dimmed. Selecting a day swaps the strip. US1 is shippable on its own.

---

## Phase 4: User Story 2 - Look closely at one hour (Priority: P2)

**Goal**: Choosing an hour reveals its full nine values in a panel below the strip, and the chosen hour carries across day switches.

**Independent Test**: Choose several hours in turn and confirm the nine values match each; then switch days and confirm the same clock hour stays chosen without re-choosing it.

**Note on tests**: US2's logic — carry-over, nearest-hour fallback, tie-breaking — lives in `hours.js` and is already covered by T003. Its remaining surface is DOM-bound and is validated by `quickstart.md` V4 and V5.

### Implementation

- [X] T016 [US2] Add `renderHourDetail(hourDetailEl, day, hour)` to `public/scripts/render.js`: a heading naming the hour and its day (FR-008), then the **nine FR-007 values** as a `<dl>` of label/value pairs, all reusing existing formatters — no new ones (research R5). Give the element `tabindex="-1"` and the id the skip link targets. Attach `aria-live="polite"` / `aria-atomic="true"` **only after the panel first holds content**, so the initial render is not announced (FR-019, the same deferred trick `renderDetail` already uses)
- [X] T017 [US2] Add `markChosenHour(hoursEl, label)` to `public/scripts/render.js`, toggling a class and `aria-current` on **existing** tiles. It must never rebuild a tile — doing so destroys the control the visitor just activated and violates FR-013 (research R8). Model it on the existing `markSelected`
- [X] T018 [US2] Add hour selection to `public/scripts/main.js`: hold `chosenHour` alongside `selectedDate`; add a second delegated listener matching `button[data-hour]` that calls `renderHourDetail` and `markChosenHour` **and nothing else — no scroll, no strip rebuild** (FR-013); on day change and on data refresh, resolve the hour through `resolveChosenHour(hours, chosenHour, nowLabel)` so it carries forward (FR-010, FR-020). The two delegated selectors (`[data-date]`, `[data-hour]`) must not overlap
- [X] T019 [P] [US2] Add the hour panel to `public/styles/layout.css`, including a **`min-height` sized to its nine rows at worst-case wrap**. Without it a long condition string wrapping where a short one did not changes the document height, the browser clamps the scroll position, and the page moves with no scroll call made (research R7a). This is the second half of FR-013
- [X] T020 [P] [US2] Add the chosen-hour indication to `public/styles/theme.css` — a pixel-idiom treatment (inverted palette block or chunky marker, not a smooth highlight) that is distinguishable by more than colour (VS-002, VS-004)

**Checkpoint**: Every hour of every day inspectable, the chosen hour carries across days, and neither the strip nor the page moves when an hour is chosen. US1 and US2 both work.

---

## Phase 5: User Story 3 - Reach the hours without a mouse, and on a phone (Priority: P3)

**Goal**: Keyboard, screen-reader and 320px visitors can read the timeline and inspect any hour as effectively as anyone else.

**Independent Test**: With the pointer unplugged, Tab through the hours, choose one, and skip past the strip in a single activation; repeat at 320px and confirm the page never scrolls sideways.

**Note**: because T011 built the tiles as real `<button>` elements, basic keyboard operability already works. This phase adds what does not come free.

### Implementation

- [X] T021 [US3] Render the skip link in `public/scripts/render.js` — a real `<a href="#hour-detail">Skip the hourly forecast</a>` immediately before the strip, targeting the `tabindex="-1"` hour panel from T016 (FR-018a, research R9). No JavaScript handler
- [X] T022 [P] [US3] Style the skip link in `public/styles/layout.css` and `public/styles/theme.css` with the standard pattern: visually hidden until focused, **fully visible while it holds focus**, and in the existing pixel idiom
- [X] T023 [US3] Add focus indication for hour tiles to `public/styles/theme.css` — a clearly visible `:focus-visible` ring in the pixel idiom, distinct from the chosen-hour treatment so a focused-but-not-chosen tile is unambiguous (FR-018)
- [X] T024 [US3] Honour `prefers-reduced-motion` in the strip repositioning from T012: pass `behavior: 'auto'` instead of `'smooth'` when the visitor has requested reduced motion, matching the existing `revealDetail` check in `public/scripts/main.js` (FR-022)
- [X] T025 [US3] Add screen-reader text to the hour tiles in `public/scripts/render.js` using the existing `srOnly` helper, so each tile announces its hour and what activating it does rather than reading as four bare numbers (FR-019)
- [X] T026 [US3] Verify at 320px and correct `public/styles/layout.css` if needed: at least 6 tiles visible without scrolling the strip, full `16:00` labels, and **no horizontal scrolling of the page** anywhere from 320px to 1920px (FR-021, SC-005, SC-010)

**Checkpoint**: All three stories independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T027 Run the full `quickstart.md` pass V1–V12. **V4 is the one to not skim** — all three of its steps, including the bottom-of-page long-value case that catches the R7a layout shift
- [ ] T028 Confirm with DevTools → Network that a hard reload makes **exactly one** `open-meteo` request, that selecting all seven days and a dozen hours adds none, and that a reload within 30 minutes makes zero (FR-014, SC-003, quickstart V12)
- [X] T029 [P] Update `README.md` — the hourly strip in the feature description, `hours.js` in the module tree, and `003-hourly-forecast-detail/` in the specification list
- [ ] T030 After merge to `main`, open the live site and confirm the forecast renders with **no CSP violation** in the console. This class of bug cannot be caught locally — the dev server enforces no CSP (DC-001, quickstart deployment check)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: needs Setup — **blocks all three stories**
- **US1 (Phase 3)**: needs Phase 2
- **US2 (Phase 4)**: needs Phase 2, and in practice needs T010's container split from US1
- **US3 (Phase 5)**: needs Phase 2; T021 needs the panel from T016, T024 needs the repositioning from T012
- **Polish (Phase 6)**: needs whichever stories are being shipped

### Honest note on story independence

Same as 002: the three stories are independently **testable** but not independently **buildable**. Six tasks touch `public/scripts/render.js` and three touch `public/scripts/main.js`. This is one static page, not a service boundary. Treat the phases as sequential increments with a shippable checkpoint at each, not as parallel workstreams.

### Within each story

- Tests before the implementation they cover (Phase 2 T003–T005)
- Data layer before render; render before wiring; CSS alongside
- Story complete and validated before moving to the next priority

### Parallel Opportunities

- **Phase 2**: T003, T004, T005 together (three different test files); then T008 and T009 together (`hours.js` and `cache.js` are independent). T006 → T007 are sequential — same file
- **Phase 3**: T014 and T015 together (`layout.css` and `theme.css`). T010 → T011 → T012 are sequential — all in `render.js`
- **Phase 4**: T019 and T020 together. T016 → T017 are sequential — same file
- **Phase 5**: little genuine parallelism. Two chains that can run alongside each other: the JS chain T021 → T024 → T025 (all `render.js`) and the CSS chain T022 → T023 (both `theme.css`). T026 comes last, since it verifies what the others produced
- **Phase 6**: T029 is independent of everything else

### Parallel Example: Phase 2

```bash
# The three test files are independent — write them together:
Task: "hours.js unit tests in tests/hours.test.js"
Task: "Hourly grouping cases in tests/weather-api.test.js"
Task: "Cache v3 cases in tests/cache.test.js"

# Then the two independent source files:
Task: "Pure hours.js module in public/scripts/hours.js"
Task: "Two cache constants in public/scripts/cache.js"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

Phases 1 → 2 → 3, then stop and validate. That already answers the question the daily table cannot — *when* during the day — because the strip shows temperature and rain chance per hour at a glance. No hour needs to be clickable for that to be useful.

### Incremental Delivery

1. **Phase 2** — data only, nothing visible. `npm test` green.
2. **Phase 3 (US1)** — the timeline appears. Shippable.
3. **Phase 4 (US2)** — hours become inspectable and carry across days. Shippable.
4. **Phase 5 (US3)** — keyboard, screen reader, 320px. Shippable.
5. **Phase 6** — validate and deploy.

---

## Notes

- **The three highest-risk tasks are T012, T019 and T007.** The first two are the scroll problem in its two forms; the third is where `0`-versus-`null` and the date-prefix grouping both live.
- **No new formatters.** `format.js` is untouched — all nine hourly values reuse existing functions (research R5). If a task seems to need a new one, re-read the contract before writing it.
- **Never assume 24 hours.** Read `hours.length`. The source's uniform grid is an observation, not a guarantee (research R2, FR-024).
- **`index.html` is not modified.** Everything new is rendered by `render.js`, as in 002.
- **No infrastructure change.** If a task appears to need one, the approach has drifted — see the plan's Deployment Constraints.
