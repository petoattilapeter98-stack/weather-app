---

description: "Task list for the Current Conditions Panel"
---

# Tasks: Current Conditions Panel

**Input**: Design documents from `/specs/004-current-conditions-panel/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. This project's established convention is that every pure module carries
`node --test` coverage and `render.js` carries none — it is deliberately logic-free. The plan's
structure names `tests/current.test.js` as a new file, so test tasks are part of the design rather
than an optional extra.

**Organization**: Grouped by user story so each can be implemented, tested, and shipped independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Every task names its exact file path

## Path Conventions

Flat static site. All source under `weather-app-project/public/`, all tests under
`weather-app-project/tests/`. Paths below are relative to `weather-app-project/`. No build step, no
bundler — files ship exactly as written (DC-002).

---

## Phase 1: Setup

**Purpose**: Establish a known-good baseline before touching anything

- [X] T001 Run `npm test` and confirm all existing suites pass, recording the baseline count before any change
- [X] T002 [P] Re-verify the live contract in `specs/004-current-conditions-panel/contracts/open-meteo-current.md` by requesting the production URL plus `current=` and confirming all eight fields are populated

**Checkpoint**: Baseline green, external contract still holds

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The data pipeline. No panel can render until `current` reaches the render layer.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T003 Append the eight `current=` fields to `FORECAST_URL` in `public/scripts/weather-api.js`, with a comment recording why the fields ride on the existing request (FR-007, DC-001) and that the model pin was verified compatible (research R1)
- [X] T004 Add `currentFrom()` and expose `current` on the ForecastSet in `public/scripts/weather-api.js`, following `detailFrom`/`hourlyFrom` exactly: `numberOrNull` per field, genuine `0` preserved, `is_day` as a tri-state boolean/null, and `time` stored as the **full** ISO local datetime rather than sliced to `HH:MM` (data-model §1)
- [X] T005 [P] Bump `CACHE_KEY` to `tata-weather-forecast-v5` and `SCHEMA_VERSION` to `5` in `public/scripts/cache.js`, adding the `v4 -> v5` line to the existing migration comment and leaving `TTL_MS` unchanged (data-model §5)
- [X] T006 [P] Extend `tests/weather-api.test.js` covering `current` absent, null, non-object, and malformed; per-field null and non-number; `0` preserved for precipitation, wind and temperature; `time` kept unsliced; `is_day` 1/0/absent mapping to true/false/null
- [X] T007 [P] Extend `tests/cache.test.js` asserting the v5 constants, that a v4-shaped entry is discarded, and that a v5 entry whose `current` is `null` is kept and served rather than rejected (data-model §5)

**Checkpoint**: `current` flows from the network through the cache to the render layer. No UI yet.

---

## Phase 3: User Story 1 - Know what it is doing outside, right now (Priority: P1) 🎯 MVP

**Goal**: A visitor lands and immediately sees the current temperature, condition, feels-like, wind, precipitation and humidity for Tata — with a night sprite after dark.

**Independent Test**: Load the page and confirm that, before scrolling or clicking anything, the current temperature, condition and feels-like temperature are readable at the top of the page.

- [X] T008 [P] [US1] Create `public/scripts/current.js` exporting `spriteForCurrent(condition, isDay)`, testing `isDay === false` rather than `!isDay` so a null daylight signal falls to the daytime sprite, and returning a night variant only for the `clear` and `partly-cloudy` categories (data-model §4, FR-015)
- [X] T009 [P] [US1] Add `weather-clear-night` and `weather-partly-cloudy-night` `<symbol>` definitions to the inline `<svg class="sprite-defs">` block in `public/index.html`, as grid-aligned `<rect>` blocks on the same `0 0 16 16` viewBox, using a new `s-moon` palette class and modifying no existing sprite (VS-003, DC-002)
- [X] T010 [P] [US1] Create `tests/current.test.js` covering `spriteForCurrent` across all eight condition categories × `true`/`false`/`null`, asserting explicitly that a null `isDay` with a clear condition yields the daytime sprite
- [X] T011 [US1] Create the panel region in `renderForecast` in `public/scripts/render.js`, inserted as the second child of the root — after the saved-copy notice, before the forecast bar — and returned as a fourth region alongside `detailEl`, `hoursEl` and `hourDetailEl` (data-model §7)
- [X] T012 [US1] Implement `renderCurrent(currentEl, current, ageMs)` in `public/scripts/render.js` rendering the eight FR-002 values via the existing `format.js` formatters, omitting the whole panel when `current` is null or `current.temperature` is null, and rendering individual nulls as `NO_VALUE` in a labelled row (FR-009, FR-010, research R7/R10)
- [X] T013 [US1] Call `renderCurrent` from `show()` in `public/scripts/main.js`, once per data load only — never from either click handler, and with no timer or re-fetch (FR-021)
- [X] T014 [P] [US1] Add the panel layout and hero temperature scale to `public/styles/layout.css`, making the current temperature visibly larger than any temperature in the forecast bar (FR-003, VS-001)
- [X] T015 [P] [US1] Add the `s-moon` palette class and the panel's pixel-art treatment to `public/styles/theme.css`, using the existing limited palette with no smoothing or gradients (VS-002)
- [X] T016 [US1] Validate User Story 1 by running scenarios V1, V4, V5, V6 and V7 from `specs/004-current-conditions-panel/quickstart.md`

**Checkpoint**: The panel answers "what is it like now" with no interaction. Shippable, but see the note in Implementation Strategy before deploying it alone.

---

## Phase 4: User Story 2 - Never be misled about how fresh "now" is (Priority: P2)

**Goal**: The panel states when its reading was taken, and says so plainly when that reading is no longer current.

**Independent Test**: Load the page twice within the retention window and confirm the second load shows the same observation with a visible timestamp naming when it was taken, and that the timestamp does not silently advance to the present.

- [X] T017 [US2] Add `STALE_AFTER_MS` (30 minutes), `observationAgeMs(observationTime, utcOffsetSeconds, nowMs)` and `isObservationStale(ageMs)` to `public/scripts/current.js`, converting via `utcOffsetSeconds` and never by constructing a `Date` from the bare string, clamping negative ages to `0`, and returning `null` for unusable input (data-model §3)
- [X] T018 [P] [US2] Extend `tests/current.test.js` covering `observationAgeMs` across several UTC offsets, the 23:50-read-at-00:05 midnight boundary, negative clamping, and null inputs; plus `isObservationStale(null) === false` and the threshold edges at 29, 30 and 31 minutes
- [X] T019 [P] [US2] Render the observation time via `clockLabel` and the fixed-text staleness statement in `renderCurrent` in `public/scripts/render.js`, deriving the time from `current.time` and never from render time (FR-005, FR-006, FR-011)
- [X] T020 [US2] Pass `ageMs` from `observationAgeMs(forecastSet.current?.time, forecastSet.utcOffsetSeconds)` into `renderCurrent` in `public/scripts/main.js`, keeping the arithmetic in `current.js` and this file orchestration-only
- [X] T021 [P] [US2] Add the observation-time and staleness-line layout to `public/styles/layout.css`
- [X] T022 [P] [US2] Add the staleness statement's treatment to `public/styles/theme.css`, perceivable by more than colour alone and not relying on the visitor interpreting the timestamp (VS-005)
- [X] T023 [US2] Validate User Story 2 by running scenarios V2, V3 and V9 from `specs/004-current-conditions-panel/quickstart.md`

**Checkpoint**: The panel can no longer present a stale reading as current. User Stories 1 and 2 both work.

---

## Phase 5: User Story 3 - Read it anywhere, and never mistake it for the forecast (Priority: P3)

**Goal**: The panel works at 320px and with assistive technology, and no visitor confuses its observed values with the hourly strip's forecast.

**Independent Test**: At 320 pixels wide, confirm the whole panel is readable with no sideways page scrolling; with a screen reader, confirm every value is announced as a labelled pair and the panel announces itself as current conditions rather than as part of the forecast.

- [X] T024 [US3] Give the panel an accessible name identifying it as the current conditions for Tata, structure its values as a `<dl>` of label/value pairs, and add a screen-reader label to the hero temperature so it is not announced as a bare number, in `public/scripts/render.js` (FR-016, data-model §8)
- [X] T025 [US3] Add the observed-versus-forecast labelling to the panel in `public/scripts/render.js`, so a discrepancy between the panel and the hourly strip's tile for the same hour does not read as an error (FR-014)
- [X] T026 [P] [US3] Make the panel fully readable from 320px through 1920px in `public/styles/layout.css` with no horizontal page scrolling and no clipped value, including the widest hero rendering — a negative two-digit temperature with its unit (FR-018, VS-006)
- [X] T027 [P] [US3] Express the observed-versus-forecast distinction by more than colour alone in `public/styles/theme.css` (VS-004)
- [X] T028 [US3] Confirm in `public/scripts/render.js` that `renderCurrent` sets no `aria-live` on the panel and that the panel contains no focusable element, so the page load is not announced over and no new focus stop is introduced (FR-017, data-model §8)
- [X] T029 [US3] Validate no forecast values leak into the panel and nothing below it changed, by running scenarios V8 and V10 from `specs/004-current-conditions-panel/quickstart.md`
- [X] T030 [US3] Validate narrow-screen and assistive-technology behaviour by running scenario V11 from `specs/004-current-conditions-panel/quickstart.md`

**Checkpoint**: All three user stories independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T031 [P] Confirm via `git diff` that `public/scripts/format.js` and `public/scripts/weather-codes.js` are unmodified — an edit to either means research R5 or R7 was wrong and the approach has drifted
- [X] T032 [P] Confirm via `git diff --stat` that no file under `infra/` or `.github/` was modified (spec Out of Scope, Constitution III)
- [X] T033 Run `npm test` and confirm every suite passes, including the new `tests/current.test.js`
- [X] T034 Validate cache migration by running scenario V12 from `specs/004-current-conditions-panel/quickstart.md`, paying particular attention to step 4 — a v5 entry with `current: null` must survive
- [X] T035 Confirm in the browser Network tab that a data load issues exactly one request and that selecting days and choosing hours issues none (FR-008, SC-002)
- [X] T036 Run the full V1–V12 sweep in `specs/004-current-conditions-panel/quickstart.md` as a final regression check and tick the Definition of Done

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies
- **Foundational (Phase 2)**: Depends on Setup — **blocks all user stories**
- **User Story 1 (Phase 3)**: Depends on Foundational
- **User Story 2 (Phase 4)**: Depends on Foundational; extends files US1 creates
- **User Story 3 (Phase 5)**: Depends on Foundational; refines the panel US1 creates
- **Polish (Phase 6)**: Depends on all desired stories

### User Story Dependencies

Unlike a typical multi-story feature, these three stories all act on **one panel** rather than on
separate surfaces. They are independently *testable* and independently *valuable*, but they are not
independently *parallelisable across developers* — US2 and US3 both extend `render.js` and the
stylesheets that US1 creates.

- **US1 (P1)**: Starts after Foundational. No dependency on other stories.
- **US2 (P2)**: Starts after US1 — it extends `current.js` (T008) and `renderCurrent` (T012).
- **US3 (P3)**: Starts after US1 — it refines the same `renderCurrent` and stylesheets.

US2 and US3 do not depend on each other and could be built in either order, but both touch
`render.js`, so running them concurrently means merge conflicts in one function.

### Within Each Story

- Pure-module work before render work; render work before `main.js` wiring
- Stylesheets are independent of the scripts and can run alongside them
- Each story ends with its own quickstart validation

### Parallel Opportunities

- **Phase 1**: T001 and T002 together
- **Phase 2**: T005 alongside T003/T004 (different file); then T006 and T007 together
- **Phase 3**: T008, T009 and T010 together at the start; T014 and T015 together at the end
- **Phase 4**: T018, T019, T021 and T022 together once T017 lands
- **Phase 5**: T026 and T027 together, alongside the `render.js` work in T024/T025
- **Phase 6**: T031 and T032 together

---

## Parallel Example: User Story 1

```bash
# Opening three tasks of US1 — a pure module, the sprites, and its tests:
Task: "Create public/scripts/current.js exporting spriteForCurrent"
Task: "Add weather-clear-night and weather-partly-cloudy-night symbols to public/index.html"
Task: "Create tests/current.test.js covering spriteForCurrent"

# Closing two tasks of US1 — the two stylesheets:
Task: "Add panel layout and hero temperature scale to public/styles/layout.css"
Task: "Add s-moon palette class and panel treatment to public/styles/theme.css"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1: Setup
2. Phase 2: Foundational — **blocks everything**
3. Phase 3: User Story 1
4. **STOP and VALIDATE**: quickstart V1, V4, V5, V6, V7

**One caveat before deploying the MVP alone.** The spec's own reasoning for US2 is that without it
the panel "is capable of lying, which is worse than not having a panel" — a saved copy can be up to
30 minutes old, and US1 alone gives the visitor no way to know. US1 is a complete, testable increment
and a legitimate stopping point for review; it is not a good stopping point for production. Treat
US1 + US2 as the deployable unit.

### Incremental Delivery

1. Setup + Foundational → data pipeline ready, no visible change
2. US1 → the panel exists → validate → demo
3. US2 → the panel is honest about its age → validate → **deploy**
4. US3 → works everywhere, for everyone, unmistakably → validate → deploy
5. Polish → regression sweep

### Notes

- `[P]` = different files, no dependencies on incomplete tasks
- Commit after each task or logical group
- The two highest-risk tasks are **T017** (age arithmetic — correct in Budapest, wrong by hours
  elsewhere if `utcOffsetSeconds` is skipped) and **T019** (stamping render time instead of
  observation time, which defeats the whole feature). Both have dedicated quickstart scenarios
- If a task requires editing `public/scripts/format.js` or `public/scripts/weather-codes.js`, stop —
  research R5 and R7 concluded neither should change, and an edit means something has drifted
