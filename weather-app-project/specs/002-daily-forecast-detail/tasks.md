---

description: "Task list for Selected-Day Detailed Forecast"
---

# Tasks: Selected-Day Detailed Forecast

**Input**: Design documents from `/specs/002-daily-forecast-detail/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/)

**Tests**: Included. Not a TDD request from the spec, but [contracts/internal-modules.md](./contracts/internal-modules.md) §"Test surface" names the modules that must be covered, and the repo already runs `node --test` over `tests/*.test.js`. Within each phase, tests are listed before the implementation they cover and should fail first.

**Organization**: Grouped by user story so each is independently implementable and testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2, US3 — maps to the user stories in spec.md
- Paths are repo-relative from `weather-app-project/`

## Path Conventions

Static single-page site, no build step. Source in `public/scripts/` and `public/styles/`; tests in `tests/`. See plan.md §"Source Code".

---

## Phase 1: Setup

**Purpose**: Establish a known-good baseline before touching anything

- [X] T001 Run `npm test` and confirm all existing suites pass, so later failures are attributable to this feature
- [X] T002 [P] Capture a live Open-Meteo response using the 12-field `daily=` URL from `specs/002-daily-forecast-detail/contracts/open-meteo-detail-fields.md` and keep it to hand as the shape reference for test fixtures

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Get the nine detail values into the data model. Every user story reads from this.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete — there is nothing to render without it.

### Tests

- [X] T003 [P] Add detail-extraction cases to `tests/weather-api.test.js`: all nine fields populated; individual field `null`; field absent entirely; placeholder day yields all-null detail; `detail` object always present and never `null`
- [X] T004 [P] Add formatter cases to `tests/format.test.js` for all six new functions, each with an explicit **`0` renders as data, `null` renders as `–`** assertion (`percentLabel(0)` → `"0%"`, `precipitationLabel(0)` → `"0 mm"`), plus `windDirectionLabel(0)` → `"N"` and `windDirectionLabel(360)` → `"N"`
- [X] T005 [P] Add cache cases to `tests/cache.test.js`: `SCHEMA_VERSION` is `2`, `CACHE_KEY` is `tata-weather-forecast-v2`, and a stored v1 entry is rejected by `readEntry` rather than returned

### Implementation

- [X] T006 Extend `FORECAST_URL` in `public/scripts/weather-api.js` with the nine daily fields listed in `contracts/open-meteo-detail-fields.md` (`daily=` goes from 3 fields to 12; no other parameter changes)
- [X] T007 Add detail extraction to `normalizeForecast` in `public/scripts/weather-api.js` per data-model.md §1–§2: build a nine-key `detail` object per day using the existing `elementAt`/`numberOrNull` helpers, add a string guard for `sunrise`/`sunset`, and give placeholder days an all-null detail object
- [X] T008 [P] Add the six pure formatters to `public/scripts/format.js` per `contracts/internal-modules.md` §2 — `percentLabel`, `precipitationLabel`, `windSpeedLabel`, `windDirectionLabel`, `uvIndexLabel`, `clockLabel`. Every one is total and returns `NO_VALUE` for unusable input; `clockLabel` slices the string and must never construct a `Date` (research R5)
- [X] T009 [P] Bump `SCHEMA_VERSION` to `2` and `CACHE_KEY` to `tata-weather-forecast-v2` in `public/scripts/cache.js` — two constants only, no logic change (research R6)

**Checkpoint**: `npm test` green. Every day in a `ForecastSet` now carries a `detail` object. Nothing is visible on the page yet.

---

## Phase 3: User Story 1 - See the fuller picture for one day (Priority: P1) 🎯 MVP

**Goal**: A detail table for the current day appears below the forecast bar on load, with nine labelled rows, without any interaction.

**Independent Test**: Load the page and confirm the table is already present under the bar, names today's weekday and date, and shows nine labelled values with units — no clicking involved. Per the story's own "Why this priority", inspecting only the current day is a complete, useful slice; day-switching arrives in US2.

**Covers**: FR-002, FR-004, FR-006, FR-007, FR-008, FR-011, FR-012, FR-017, FR-018, FR-019

### Implementation

- [X] T010 [US1] Split `renderForecast` in `public/scripts/render.js` so it builds the bar **and** an empty detail region, returning the detail element (`contracts/internal-modules.md` §4). DOM order within the root must be **stale notice → day list → detail region → freshness stamp**: the detail region goes directly after the day list (FR-002) and the existing `.freshness` line stays last on the page. The bar must remain fully visible and unreordered (FR-019)
- [X] T011 [US1] Implement `renderDetail(detailEl, day, barEl)` in `public/scripts/render.js`: a heading naming the day's weekday and date (FR-006), then exactly nine label/value rows in the FR-007 order, each with its unit via the Phase 2 formatters (FR-008). Set text with `textContent` only, never `innerHTML`
- [X] T012 [US1] Add the not-available branch to `renderDetail` in `public/scripts/render.js`: when `day.isAvailable` is false, render a clear "detail not available for this day" panel instead of the nine rows — no zeros, no dashes posing as data (FR-011)
- [X] T013 [US1] In `public/scripts/main.js`, select `days[0].date` after each successful render path (fresh fetch, cache hit, and stale cache) and call `renderDetail` for it (FR-004). Do **not** scroll on this initial render (research R7)
- [X] T014 [P] [US1] Style the detail table in `public/styles/layout.css`: label/value rows, spacing, and the region's position directly below the bar
- [X] T015 [P] [US1] Style the detail table in `public/styles/theme.css` to the existing retro palette and pixel/monospace typeface, with no smoothing or gradients (FR-017, VS-002, VS-004)
- [X] T016 [US1] Walk scenarios **V1** and **V7** in `specs/002-daily-forecast-detail/quickstart.md`, including the `precipitation_sum: 0` check that a genuine zero reads `0 mm` and not `–`

**Checkpoint**: The page shows today's nine-value detail table on load. US1 is shippable on its own.

---

## Phase 4: User Story 2 - Switch between days and compare (Priority: P2)

**Goal**: Any of the seven days can be selected, the bar shows which is selected, and the table updates in place with no page reload and no extra network request.

**Independent Test**: Select each of the seven days in turn and confirm the table's heading and all nine values change to match, exactly one day is marked selected at a time, and the Network panel shows the API request count never moves.

**Covers**: FR-001, FR-003, FR-005, FR-009, FR-010, FR-015, VS-001, VS-003

### Tests

- [X] T017 [P] [US2] Create `tests/selection.test.js` covering the four rules in `contracts/internal-modules.md` §1: no previous date → `days[0].date`; previous date present → unchanged; previous date absent from the set → `days[0].date`; empty or non-array input → `null`. Add a case asserting a day with `isAvailable: false` is still a valid selection target

### Implementation

- [X] T018 [US2] Create `public/scripts/selection.js` exporting `resolveSelectedDate(days, previousDate)` — a total function that never throws and only ever returns `null` or a date present in `days` (research R8, data-model.md §3)
- [X] T019 [US2] In `public/scripts/render.js`, make each day card a `<button>` carrying `data-date` and `aria-current` (research R3). Days with no data stay real, focusable buttons — never `disabled` (FR-011)
- [X] T020 [US2] In `public/scripts/main.js`, add a **single delegated** click listener on the bar that resolves the clicked `data-date` and calls `renderDetail` — no per-button listeners, no refetch (FR-010)
- [X] T021 [US2] In `public/scripts/render.js`, have `renderDetail` move `aria-current` and the selected class between day buttons **without rebuilding or replacing any button** — rebuilding drops keyboard focus and breaks US3 (research R2)
- [X] T022 [US2] In `public/scripts/main.js`, route every selection decision through `resolveSelectedDate` so a data refresh keeps the chosen day and falls back to the current day when it is gone (FR-015)
- [X] T023 [P] [US2] Add the selected-day indication to `public/styles/theme.css` in the pixel-art idiom (chunky border, inverted block, or pixel marker) and distinguishable by **more than colour alone** (VS-001, VS-003)
- [X] T024 [US2] Walk scenarios **V2**, **V2b**, **V3**, and **V9** in `specs/002-daily-forecast-detail/quickstart.md`. V3 is the Constitution IV gate: selecting all seven days must leave the `api.open-meteo.com` request count at exactly one. V2b measures the SC-002 100 ms budget rather than eyeballing it

**Checkpoint**: All seven days selectable, selection visible, zero extra requests. US1 and US2 both work.

---

## Phase 5: User Story 3 - Reach the detail without a mouse, and on a phone (Priority: P3)

**Goal**: Keyboard and screen-reader users select days as effectively as mouse users, and the feature works on a 320px screen.

**Independent Test**: Using only the keyboard, tab to each of the seven days, activate one, and confirm the table updates **and focus stays on the button just activated**. Repeat at 320px and confirm the table is brought into view.

**Covers**: FR-013, FR-014, FR-016, FR-020

### Implementation

- [X] T025 [US3] Add a clearly visible focus indicator for day buttons in `public/styles/theme.css`, styled to the pixel-art idiom and not relying on the browser default alone (FR-013)
- [X] T026 [US3] Add `aria-live="polite"` to the detail region in `public/scripts/render.js` so replacing its contents is announced (FR-014). Set the attribute **after** the initial `renderDetail` from T013 has populated the region — a live region that is already populated when the attribute is applied does not announce, which is what FR-004's no-interaction load requires. Only visitor-driven replacements should be announced
- [X] T027 [US3] In `public/scripts/main.js`, call `detailEl.scrollIntoView({ block: 'nearest', behavior })` from the **click listener only**, with `behavior` set to `'auto'` when `matchMedia('(prefers-reduced-motion: reduce)').matches` and `'smooth'` otherwise (FR-020, research R7). The initial render from T013 must not scroll
- [X] T028 [P] [US3] Make the detail table readable from 320px upward in `public/styles/layout.css` with no horizontal page scrolling, accounting for the existing single-column stack below 34rem (FR-016)
- [X] T029 [US3] Walk scenarios **V4** and **V5** in `specs/002-daily-forecast-detail/quickstart.md`. V4 step 4 — focus staying put after activation — is the specific regression research R2 exists to prevent

**Checkpoint**: All three stories independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T030 Run `npm test` and confirm every suite passes, including the new `tests/selection.test.js`
- [X] T031 Walk the remaining scenarios **V6**, **V8**, and **V10** in `specs/002-daily-forecast-detail/quickstart.md` — placeholder-day selection, the v1→v2 cache transition, and the offline/no-cache path
- [X] T032 Run the Constitution checks at the foot of `specs/002-daily-forecast-detail/quickstart.md`: `public/` still static-only, no new dependencies in `package.json`, no build step, no infra touched
- [X] T033 [P] Update `README.md` if the feature description needs it — the run and test commands are unchanged

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: needs Setup — **blocks all three stories**
- **US1 (Phase 3)**: needs Phase 2
- **US2 (Phase 4)**: needs Phase 2. Builds on the render split from T010 in practice, so running it truly parallel to US1 means both touching `render.js`
- **US3 (Phase 5)**: needs Phase 2. T026/T027 assume the detail region (T010) and the delegated listener (T020) exist
- **Polish (Phase 6)**: needs whichever stories are being shipped

### Honest note on story independence

The three stories are independently **testable**, but they are not independently **buildable** the way a multi-service feature would be — five of the tasks touch `public/scripts/render.js` and four touch `public/scripts/main.js`. This is a single static page, not a service boundary. Treat the phases as sequential increments with a shippable checkpoint at each, rather than as parallel workstreams.

### Within each story

- Tests before the implementation they cover (Phase 2 T003–T005, Phase 4 T017)
- Data layer before render; render before wiring; CSS alongside
- Story complete and validated before moving to the next priority

### Parallel Opportunities

- **Phase 2**: T003, T004, T005 together (three different test files); then T008 and T009 together (`format.js` and `cache.js` are independent). T006 → T007 are sequential — same file
- **Phase 3**: T014 and T015 together (`layout.css` and `theme.css`). T010 → T011 → T012 are sequential — all in `render.js`
- **Phase 4**: T017 can be written while Phase 3 is in flight. T023 is independent of the JS tasks
- **Phase 5**: T028 is independent of T025/T026/T027

### Parallel Example: Phase 2

```bash
# The three test files are independent — write them together:
Task: "Detail-extraction cases in tests/weather-api.test.js"
Task: "Six formatter cases in tests/format.test.js"
Task: "Cache version cases in tests/cache.test.js"

# Then the two independent source files:
Task: "Six formatters in public/scripts/format.js"
Task: "Two cache constants in public/scripts/cache.js"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → baseline green
2. Phase 2 Foundational → detail data reaches the model
3. Phase 3 US1 → today's table renders on load
4. **STOP and VALIDATE**: quickstart V1 and V7
5. Shippable — the page answers "will it rain today, how windy, when does it get dark"

### Incremental Delivery

1. Setup + Foundational → foundation ready
2. + US1 → validate → ship (MVP)
3. + US2 → validate → ship (all seven days selectable)
4. + US3 → validate → ship (keyboard, screen reader, 320px)

Each increment leaves the page working and adds value without breaking the previous one.

---

## Notes

- The single most likely bug in this feature is rendering a genuine `0` as "no data". `0` and `null` are distinct at every layer — see data-model.md §1, asserted in T004, checked again in T016.
- The second most likely is losing keyboard focus on selection. T021 forbids rebuilding buttons; T029 tests for it.
- `public/index.html` is not touched — the detail region is created by `render.js`.
- No new dependencies, no build step. `npm run serve` and `npm test` are unchanged.
- Commit after each task or logical group; stop at any checkpoint to validate.
