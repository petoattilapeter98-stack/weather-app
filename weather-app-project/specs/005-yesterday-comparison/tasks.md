---

description: "Task list for the Yesterday Comparison"
---

# Tasks: Yesterday Comparison

**Input**: Design documents from `/specs/005-yesterday-comparison/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. This project's established convention is that every pure module carries
`node --test` coverage and `render.js` carries none — it is deliberately logic-free.
`contracts/internal-modules.md` names a four-file test surface, so test tasks are part of the design
rather than an optional extra.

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

**Purpose**: Establish a known-good baseline, and confirm the external contract still holds before
building on it

- [X] T001 Run `npm test` and confirm all existing suites pass, recording the baseline count before any change
- [X] T002 [P] Re-verify the live contract in `specs/005-yesterday-comparison/contracts/open-meteo-past-day.md` by requesting the production URL plus `past_days=1` and confirming that `daily.time` returns 8 entries beginning yesterday, `hourly.time` returns 192 beginning yesterday 00:00, the previous day's `temperature_2m` has no nulls, and `hourly.uv_index` is still fully populated

**Checkpoint**: Baseline green, external contract still holds

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The data pipeline, and the regression this feature risks. No line can render until
yesterday's temperature reaches the render layer — and nothing may ship until the seven-day window is
proven unmoved.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T003 Append `&past_days=1` to `FORECAST_URL` in `public/scripts/weather-api.js`, with a comment recording that the previous day rides the existing request (FR-008, FR-009, DC-001), that `past_hours` was measured and rejected (research R4), and that the values are the pinned model's hindcast rather than observations (research R2)
- [X] T004 Replace the `startMs` derivation in `normalizeForecast` in `public/scripts/weather-api.js` with the three-step resolution — `current.time`'s date part, else `fetchedAtMs` shifted by `utc_offset_seconds`, else `daily.time[0]` — leaving `indexByDate`, the seven-step walk and the placeholder padding untouched (data-model §5, FR-012)
- [X] T005 Add the `previousDayTemperature(hourly, currentTime)` helper and expose `previousTemperature` on `CurrentConditions` in `public/scripts/weather-api.js`: floor `current.time` to its hour, step back one calendar day on the date string, look the key up in `hourly.time` by exact match, and return `numberOrNull` bounded to −90 °C..+60 °C — never a neighbouring hour, never an aggregate, never interpolated (data-model §3, FR-007)
- [X] T006 [P] Bump `CACHE_KEY` to `tata-weather-forecast-v6` and `SCHEMA_VERSION` to `6` in `public/scripts/cache.js`, adding the `v5 -> v6` line to the existing migration comment and leaving `TTL_MS` unchanged (data-model §4, FR-018)
- [X] T007 [P] Extend `tests/weather-api.test.js` covering the re-anchoring across all three resolution steps, a `past_days`-shaped fixture (8 daily rows starting yesterday) still yielding seven days beginning with today and no day but today flagged `isToday`, an unchanged fixture producing byte-identical output to today's, and `previousTemperature` extraction including the missing-hour and out-of-bounds cases
- [X] T008 [P] Extend `tests/cache.test.js` asserting the v6 constants, that a v5-shaped entry is discarded, and that a v6 entry whose `previousTemperature` is `null` is kept and served rather than rejected

**Checkpoint**: Yesterday's temperature flows from the network through the cache to the render layer,
and the forecast bar still starts today. No UI yet.

---

## Phase 3: User Story 1 - Calibrate against a day you actually remember (Priority: P1) 🎯 MVP

**Goal**: A visitor lands and sees, under the hero temperature, how now compares with the same clock
hour yesterday — in words, with a magnitude.

**Independent Test**: Load the page on a day whose temperature differs from yesterday's and confirm
that, without scrolling or clicking, the panel states the comparison in words.

- [X] T009 [P] [US1] Add `temperatureComparison(current)` to `public/scripts/current.js` returning `{direction, degrees}` for the warmer and colder cases, deriving `degrees` from `Math.round(Math.abs(current − previous))` and `direction` from the sign of the raw difference — rounding the difference, never the operands (data-model §2, plan "Rounding, and the one arithmetic trap")
- [X] T010 [P] [US1] Add `comparisonLabel(comparison)` to `public/scripts/format.js` returning `'N° warmer than at this time yesterday'` and `'N° colder than at this time yesterday'`, with no word claiming provenance — not "measured", not "observed", not "actual" (FR-020, research R2)
- [X] T011 [P] [US1] Extend `tests/current.test.js` covering `temperatureComparison` for the warmer and colder paths, asserting `degrees` is always a non-negative integer and never `-0`
- [X] T012 [P] [US1] Extend `tests/format.test.js` covering `comparisonLabel` for the warmer and colder sentences, asserting the phrase "at this time yesterday" is present so the baseline cannot be misread as yesterday's high (FR-003)
- [X] T013 [US1] Render the sentence inside `renderCurrent` in `public/scripts/render.js`, after the hero temperature, as one element carrying the string via `textContent` — inside the region already labelled by `CURRENT_HEADING_ID`, with no `aria-live` and no control (depends on T009, T010)
- [X] T014 [P] [US1] Add the line's placement under the hero temperature to `public/styles/layout.css`, keeping the hero temperature visually dominant (FR-013, VS-001)
- [X] T015 [P] [US1] Add the line's subdued pixel-art treatment to `public/styles/theme.css` using the existing limited palette, with no new colour and no reliance on colour to carry warmer versus colder (VS-002, VS-003)
- [X] T016 [US1] Validate User Story 1 by running scenarios V1, V6 and V7 from `specs/005-yesterday-comparison/quickstart.md`

**Checkpoint**: The line appears and reads correctly on an ordinary day. It is **not yet safe** — see
the caveat in Implementation Strategy.

---

## Phase 4: User Story 2 - Never be told a difference that is not there (Priority: P2)

**Goal**: The line states "about the same" when the difference is below what the panel's own digits can
show, and disappears entirely — no dash, no placeholder, no reserved gap — when yesterday is missing or
unusable.

**Independent Test**: Force yesterday's reading to be absent and confirm the panel renders exactly as it
does today, with nothing where the line would have been.

- [X] T017 [P] [US2] Add the `'same'` branch to `temperatureComparison` in `public/scripts/current.js`, enforcing the invariant that `degrees === 0` if and only if `direction === 'same'`, and returning `null` whenever either temperature is unusable (FR-004, FR-005, data-model §2)
- [X] T018 [P] [US2] Add the `'About the same as at this time yesterday'` case to `comparisonLabel` in `public/scripts/format.js`, returning no number in that sentence, and returning `null` — not `NO_VALUE` — for `null` or malformed input, so absence removes the element rather than emptying it (FR-005, contracts/internal-modules.md)
- [X] T019 [US2] Make `renderCurrent` in `public/scripts/render.js` append **no element at all** when the label is `null`, rather than an element with empty text, so no reserved space or reflow remains where the line would have been (FR-005, SC-004)
- [X] T020 [P] [US2] Extend `tests/current.test.js` with the rounding-last cases — `39.4` vs `38.6` yielding `{warmer, 1}` though both display as `39°`, and a `−0.5` difference yielding `{colder, 1}` and never `-0` — plus null temperature, null baseline, and malformed input all yielding `null` (SC-003)
- [X] T021 [P] [US2] Extend `tests/format.test.js` with the "about the same" sentence asserting it contains no digit, and `null` passing straight through
- [X] T022 [US2] Validate User Story 2 by running scenarios V2, V3, V4, V5 and V8 from `specs/005-yesterday-comparison/quickstart.md`

**Checkpoint**: The line is honest. This plus US1 is the deployable unit.

---

## Phase 5: User Story 3 - Read it anywhere, and do not let it crowd the panel (Priority: P3)

**Goal**: The sentence is readable at 320 pixels, announced properly by a screen reader, and adds no
focus stop — with the panel's existing hierarchy intact.

**Independent Test**: At 320 pixels wide, confirm the line is fully readable with no sideways page
scrolling and the hero temperature still uncropped; with a screen reader, confirm the line is announced
within the panel as a complete statement.

- [X] T023 [P] [US3] Add the narrow-width rules for the line to `public/styles/layout.css`, allowing it to wrap onto a second line while keeping the hero temperature uncropped and dominant at 320px — including at its widest rendering, a negative two-digit value with its unit (FR-016, VS-005, SC-007)
- [X] T024 [US3] Confirm in `public/scripts/render.js` that the line sits inside the region labelled by `CURRENT_HEADING_ID`, carries no `tabindex`, no control and no `aria-live`, and is announced as one complete sentence rather than a bare number (FR-014, FR-015)
- [ ] T025 [US3] Validate User Story 3 by running scenarios V9, V10 and V11 from `specs/005-yesterday-comparison/quickstart.md`
  - **Partially complete.** V9 and V11 are automated in `tests/browser/quickstart.mjs` and pass. **V10 is
    outstanding**: it needs a real screen reader (NVDA / VoiceOver / Orca) driven by a person. What was
    verified instead, and is not a substitute: the line renders inside the region labelled by
    `current-heading`, carries no `tabindex` and no `aria-live`, and reads as a complete sentence.

**Checkpoint**: All three stories independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T026 [P] Run scenario V12 from `specs/005-yesterday-comparison/quickstart.md` — `grep -rniE 'measur|observ|actual' public/scripts/format.js` — confirming this feature introduced no provenance claim (FR-020)
- [X] T027 [P] Update `README.md` to describe the comparison line in the page's own voice, stating the baseline as the same clock hour on the previous day, and **without** calling either side a measurement (FR-020) — see Notes on the tension this creates with the existing text
- [X] T028 Run the full regression sweep: `npm test` green across all suites, then by eye confirm the 7-day bar, daily detail table and hourly strip are unchanged in content, layout and behaviour; day selection and hour carry-over still work; and the panel's existing eight values, sprite, timestamp and staleness notice are untouched (FR-011)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS all user stories**
- **User Stories (Phases 3–5)**: All depend on Phase 2
- **Polish (Phase 6)**: Depends on all desired stories being complete

### User Story Dependencies

- **US1 (P1)**: Starts after Phase 2. No dependency on other stories.
- **US2 (P2)**: Starts after Phase 2. Extends the same two functions US1 creates, so in practice it
  follows US1 rather than running beside it — the thinnest story boundary in this feature (see Notes).
- **US3 (P3)**: Starts after Phase 2. Touches only CSS and a render assertion, so it is genuinely
  independent of US1 and US2 and could be done by a second person in parallel.

### Within Each User Story

- Pure modules before render
- Render before styles
- Validation task last

### Parallel Opportunities

- T006, T007 and T008 are three different files with no ordering between them
- T009–T012 are four different files: two pure modules and their two test files
- T014 and T015 are the two stylesheets
- T017 and T018 are two different pure modules; T020 and T021 their two test files
- US3 in its entirety can run beside US1 and US2

---

## Parallel Example: User Story 1

```bash
# Opening four tasks of US1 — two pure modules and their tests:
Task: "Add temperatureComparison to public/scripts/current.js"
Task: "Add comparisonLabel to public/scripts/format.js"
Task: "Extend tests/current.test.js for the warmer and colder paths"
Task: "Extend tests/format.test.js for the warmer and colder sentences"

# Closing two tasks of US1 — the two stylesheets:
Task: "Add the line's placement to public/styles/layout.css"
Task: "Add the line's subdued treatment to public/styles/theme.css"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1: Setup
2. Phase 2: Foundational — **blocks everything**
3. Phase 3: User Story 1
4. **STOP and VALIDATE**: quickstart V1, V6, V7

**The same caveat 004 carried applies here, and more sharply.** US1 alone produces a line that can say
"0° warmer than at this time yesterday" on a half-degree difference, and can render a comparison built
from an implausible baseline. The spec's own reasoning for US2 is that without it the line "is capable
of lying, which is worse than not having a line". US1 is a complete, testable increment and a legitimate
stopping point for review; it is not a stopping point for production. **Treat US1 + US2 as the
deployable unit.**

### Incremental Delivery

1. Setup + Foundational → data flows, window proven unmoved, no visible change
2. US1 → the line exists → validate → demo
3. US2 → the line is honest → validate → **deploy**
4. US3 → readable and announced everywhere → validate → deploy
5. Polish → regression sweep

### Notes

- `[P]` = different files, no dependencies on incomplete tasks
- Commit after each task or logical group
- **The single highest-risk task is T004** (the re-anchoring). Get it wrong and the forecast bar shows
  yesterday through day five, marks yesterday as today, and drops the seventh day — with no console
  error and every pre-existing unit test still passing. V6 exists for exactly this and should be run
  the moment T004 lands, not deferred to the story checkpoint.
- **The second-highest is T009's rounding order.** Rounding the two temperatures before subtracting
  disagrees with rounding the difference, and the disagreement is invisible in casual testing because
  it only shows up when the operands straddle a rounding boundary. T020 pins it.
- If a task requires editing `public/scripts/main.js`, `public/scripts/hours.js`,
  `public/scripts/selection.js`, `public/scripts/weather-codes.js` or `public/index.html`, stop — the
  plan concluded none of them should change, and an edit means something has drifted.
- **T027 has a known tension, and it is deliberate.** The README currently says the panel's "values are
  measurements". Research R3 established that they are the pinned model's estimate of the present, not
  station readings — the same test that disqualified yesterday's values disqualifies today's. Correcting
  that sentence belongs to feature 004, not here. T027's scope is to add the comparison line's
  description without repeating the claim; leave the existing sentence alone and let the 004 follow-up
  decide it.
- **Not a task here**: research R3's finding about 004's "observed conditions" framing. It is recorded
  in `research.md` and raised in the plan's completion report. It changes no code in this feature.
