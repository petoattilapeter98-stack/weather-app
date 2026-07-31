---
description: "Task list for Tata 7-Day Weather Forecast Page"
---

# Tasks: Tata 7-Day Weather Forecast Page

**Input**: Design documents from `/specs/001-tata-weather-forecast/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/)

**Tests**: Included. [plan.md](./plan.md) specifies `node --test` coverage of the pure logic
modules, and [contracts/internal-modules.md](./contracts/internal-modules.md) defines the
pure/impure seam that makes those tests possible with zero dependencies.

**Organization**: Tasks are grouped by user story so each can be implemented, tested, and shipped
independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Exact file paths are included in every task

## Path Conventions

Static single-page site, no build step. `public/` is both source and deployable output; `tests/`
sits outside it so tests are never deployed. Paths are repo-relative per
[plan.md](./plan.md) → Project Structure.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project skeleton and zero-dependency tooling

- [X] T001 Create the directory tree `public/styles/`, `public/scripts/`, `public/assets/sprites/`, `public/assets/fonts/`, and `tests/` at the repository root
- [X] T002 Create `package.json` declaring `"type": "module"`, `"private": true`, and scripts `"test": "node --test tests/*.test.js"` and `"serve": "python3 -m http.server 8000 --directory public"` — it MUST have zero dependencies and zero devDependencies (Constitution V)
- [X] T003 [P] Create `.gitignore` covering `node_modules/`, `.DS_Store`, and editor directories
- [X] T004 [P] Create a placeholder `README.md` at the repository root with the project name and a one-line description (filled out fully in T032)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The page shell and base styles every user story builds on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 Create `public/index.html` with the semantic page skeleton: `<h1>` title, a "Tata, Hungary" location label (FR-008), an `aria-live="polite"` state container that `render.js` will populate, a last-updated slot, a footer for attribution, and `<script type="module" src="./scripts/main.js">`
- [X] T006 [P] Create `public/styles/reset.css` with a minimal reset (box-sizing, margin/padding zeroing, `img`/`svg` display and `max-width: 100%`) and link it from `public/index.html`

**Checkpoint**: A blank but valid page loads over `python3 -m http.server 8000 --directory public`

---

## Phase 3: User Story 1 - See the week ahead in Tata at a glance (Priority: P1) 🎯 MVP

**Goal**: Seven days of real forecast data for Tata — weekday, date, condition label, and Celsius
high/low — visible on load with no interaction, plus correct loading, error, and stale states.

**Independent Test**: Open the page with no prior interaction and confirm seven distinct days of
Tata forecast data appear, each with a day label, a condition, and high/low temperatures. Then run
quickstart scenarios V1, V4, V5, V6, V7, V8, V9.

### Tests for User Story 1 ⚠️

> **Write these FIRST and confirm they FAIL before implementing T011–T019**

- [X] T007 [P] [US1] Write `tests/weather-codes.test.js`: assert every WMO code in the mapping table of [research.md](./research.md) §R3 resolves to the expected category and label; assert `null`, `undefined`, `NaN`, a string, and an unmapped code (e.g. `999`) all return the `unknown` category; assert `spriteId` is always `weather-${category}`
- [X] T008 [P] [US1] Write `tests/format.test.js`: assert `weekdayLabel`/`dateLabel` treat the ISO input as a calendar date so results do not shift under a non-UTC `TZ`; assert `temperatureLabel` rounds half away from zero, renders negatives as `-12°`, and renders `null`/`undefined`/`NaN` as `–`; assert `lastUpdatedLabel` produces sensible relative text
- [X] T009 [P] [US1] Write `tests/weather-api.test.js` against `normalizeForecast` fixtures: exactly 7 days from a well-formed payload; fewer than 7 padded with `isAvailable: false`; more than 7 truncated; a date gap filled with a placeholder rather than collapsed; `null` temperatures preserved as `null`; unmapped codes falling back to `unknown`; missing `daily.time` throwing `ForecastError`
- [X] T010 [P] [US1] Write `tests/cache.test.js` with a stubbed `globalThis.localStorage`: fresh entry returned before `expiresAt`; `readCache` returns `null` after expiry while `readStaleCache` still returns it; unparseable JSON and a `schemaVersion` mismatch both read as a miss; a `setItem` that throws (quota/private mode) does not propagate

### Implementation for User Story 1

- [X] T011 [P] [US1] Implement `public/scripts/weather-codes.js` exporting `conditionFromCode(wmoCode)` and `CATEGORIES` per [contracts/internal-modules.md](./contracts/internal-modules.md) §1 — a total function that never throws, using the mapping table from [research.md](./research.md) §R3
- [X] T012 [P] [US1] Implement `public/scripts/format.js` exporting `weekdayLabel`, `dateLabel`, `temperatureLabel`, and `lastUpdatedLabel` per [contracts/internal-modules.md](./contracts/internal-modules.md) §2 — parse ISO dates as calendar dates, never as instants
- [X] T013 [US1] Implement `normalizeForecast(rawJson, fetchedAtMs)` and `class ForecastError` in `public/scripts/weather-api.js`, building the `ForecastSet`/`DailyForecast` shapes from [data-model.md](./data-model.md) and enforcing every row of the handling table in [contracts/open-meteo-forecast.md](./contracts/open-meteo-forecast.md) (depends on T011)
- [X] T014 [US1] Add `fetchForecast()` to `public/scripts/weather-api.js`: `GET` the fixed Open-Meteo URL from [contracts/open-meteo-forecast.md](./contracts/open-meteo-forecast.md) (lat `47.65289`, lon `18.31838`, `timezone=Europe/Budapest`, `forecast_days=7`) with `AbortSignal.timeout(10000)`, no custom headers, throwing `ForecastError` with a visitor-safe message on non-2xx, `error: true` bodies, timeouts, and network failures (depends on T013)
- [X] T015 [P] [US1] Implement `public/scripts/cache.js` exporting `readCache`, `readStaleCache`, and `writeCache` against key `tata-weather-forecast-v1` with `schemaVersion: 1` and a 30-minute TTL per [data-model.md](./data-model.md) — every path wrapped in try/catch so no storage failure ever surfaces
- [X] T016 [US1] Implement `renderForecast(rootEl, forecastSet, { isStale })` in `public/scripts/render.js`: a `<ul>` of seven `<li>` day cards, each with weekday, date, condition label, and high/low; mark the `isToday` card; render unavailable days as visibly marked "no data" cards; render the last-updated stamp (FR-013) and the staleness notice when `isStale` (depends on T012)
- [X] T017 [US1] Add `renderLoading(rootEl)` and `renderError(rootEl)` to `public/scripts/render.js` — a friendly loading indication (FR-010) and a friendly unavailable message carrying no raw error text, status codes, or fabricated values (FR-009); all text set via `textContent`, never `innerHTML`
- [X] T018 [US1] Create `public/styles/layout.css` with a legible base layout for the day cards, the loading state, and the error state, reserving width for four-character temperatures (e.g. `-12°`); link it from `public/index.html`
- [X] T019 [US1] Implement `public/scripts/main.js` orchestrating `renderLoading → readCache → fetchForecast → writeCache → renderForecast`, falling back to `readStaleCache` on fetch failure and to `renderError` when no cache exists, exactly per the flow in [contracts/internal-modules.md](./contracts/internal-modules.md) §6 (depends on T014, T015, T016, T017)

**Checkpoint**: `node --test tests/*.test.js` passes and the page shows a real 7-day Tata forecast. This is
a shippable MVP — plain-looking, but complete and correct.

---

## Phase 4: User Story 2 - Read the forecast through artwork (Priority: P2)

**Goal**: The retro pixel-art visual language — chunky condition sprites, a limited palette, and a
pixel typeface — applied consistently across every state of the page.

**Independent Test**: Render the page against fixtures covering all eight condition categories and
confirm a viewer can name each day's condition from the artwork alone, with text labels covered
(quickstart V2, SC-003).

### Implementation for User Story 2

- [X] T020 [P] [US2] Author `public/assets/sprites/clear.svg`, `partly-cloudy.svg`, and `cloudy.svg` as grid-aligned `<rect>` blocks on a 16×16 `viewBox` per [research.md](./research.md) §R4, using `currentColor` or CSS custom properties so they can be recoloured from the palette
- [X] T021 [P] [US2] Author `public/assets/sprites/rain.svg`, `snow.svg`, and `thunderstorm.svg` in the same 16×16 grid style, each unmistakably distinct from the others at a glance
- [X] T022 [P] [US2] Author `public/assets/sprites/fog.svg` and `public/assets/sprites/unknown.svg` in the same style — `unknown.svg` is the FR-011 fallback and should read as a neutral "no data" glyph
- [X] T023 [P] [US2] Download the Press Start 2P webfont to `public/assets/fonts/press-start-2p.woff2` and commit the SIL Open Font License text alongside it at `public/assets/fonts/OFL.txt`
- [X] T024 [US2] Create `public/styles/theme.css` defining the limited retro palette as CSS custom properties, the `@font-face` rule for Press Start 2P with `font-display: swap`, a dithering utility for backgrounds, and `image-rendering: pixelated` on sprites; apply the pixel font to the title and day headings and the system monospace stack to dates and temperatures per [research.md](./research.md) §R5 (depends on T023); link it from `public/index.html`
- [X] T025 [US2] Update `renderForecast` in `public/scripts/render.js` to render each day's sprite from `condition.spriteId` with `aria-hidden="true"` (the condition is already present as adjacent text) (depends on T020, T021, T022)
- [X] T026 [US2] Style the loading and error states in the pixel-art language in `public/styles/theme.css` and `public/styles/layout.css` so no state falls back to unstyled browser defaults (VS-005)
- [X] T027 [P] [US2] Create `public/assets/favicon.svg` as a pixel-art mark consistent with the sprite set and reference it from `public/index.html`
- [X] T028 [US2] Verify contrast and legibility of all text against the styled backgrounds (VS-006) and run quickstart scenario V2, including the 200% zoom check for hard sprite edges

**Checkpoint**: The page reads as a deliberate pixel-art composition, and every condition is
identifiable from its sprite alone.

---

## Phase 5: User Story 3 - Use it comfortably on a phone (Priority: P3)

**Goal**: The full 7-day forecast stays readable and complete from 320 px to 1920 px with no
horizontal page scrolling.

**Independent Test**: Load the page at 320, 375, 768, 1280, and 1920 px and confirm all seven days
remain reachable and legible with no horizontal scrolling (quickstart V3, SC-004).

### Implementation for User Story 3

- [X] T029 [US3] Add the responsive forecast grid to `public/styles/layout.css` — a single column on narrow screens widening to a seven-across row on desktop, using fluid units and `minmax()` rather than fixed pixel widths
- [X] T030 [US3] Constrain sprite and typographic scaling in `public/styles/layout.css` and `public/styles/theme.css` so nothing overflows at 320 px and the artwork is neither stretched nor pixel-doubled unevenly on wide screens
- [X] T031 [US3] Run quickstart scenario V3 across all five widths and fix any horizontal overflow, clipped text, or overlapping cards

**Checkpoint**: All three user stories are independently functional.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T032 [P] Write the full `README.md`: what the site is, `npm run serve` / `npm test`, the no-build-step design, and a pointer to `specs/001-tata-weather-forecast/`
- [X] T033 [P] Add the "Weather data by Open-Meteo" courtesy credit to the footer of `public/index.html`
- [X] T034 Accessibility pass over `public/index.html` and `public/scripts/render.js`: confirm the `aria-live="polite"` state container announces transitions, the forecast is a `<ul>`/`<li>` list, sprites are `aria-hidden`, and heading order is sane
- [X] T035 Verify total page weight is under 150 KB and that the loaded page makes no third-party requests other than `api.open-meteo.com` (Constitution IV) using the devtools Network panel
- [X] T036 Run the full suite with `node --test tests/*.test.js` and confirm every test passes
- [X] T037 Run all quickstart scenarios V1–V9 end to end and record any deviation
- [X] T038 Run the Constitution spot-check at the end of [quickstart.md](./quickstart.md): `public/` is static-only, no IaC or deploy scripts exist anywhere in the repo, and `package.json` still has zero dependencies

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **blocks all user stories**
- **User Story 1 (Phase 3)**: Depends on Foundational. No dependency on US2 or US3
- **User Story 2 (Phase 4)**: Depends on Foundational. T025 edits `render.js`, created in US1 — see the note below
- **User Story 3 (Phase 5)**: Depends on Foundational. T029/T030 edit `layout.css`, created in US1
- **Polish (Phase 6)**: Depends on all desired user stories

### A note on story independence

US2 and US3 are independently *testable* but not independently *startable* in this codebase: both
edit files that US1 creates (`render.js`, `layout.css`). This is a natural consequence of a
single-page site with no component framework, and it is cheaper than inventing an abstraction to
avoid it (Constitution V). In practice: build US1 first, then US2 and US3 can proceed in parallel
provided their authors stay in their own selectors and functions.

### Within User Story 1

```text
T007–T010 (tests, all parallel)
    ↓ must fail first
T011, T012, T015 (parallel — independent modules)
    ↓
T013 → T014          (both in weather-api.js, sequential)
T016 → T017          (both in render.js, sequential)
T018                 (layout.css, independent)
    ↓
T019 (main.js — needs all of the above)
```

### Parallel Opportunities

- **Phase 1**: T003 and T004 together
- **Phase 3 tests**: T007, T008, T009, T010 — four separate files, fully parallel
- **Phase 3 implementation**: T011, T012, T015 together (three independent modules)
- **Phase 4**: T020, T021, T022, T023, T027 together — five independent asset tasks
- **Phase 6**: T032 and T033 together

---

## Parallel Example: User Story 1

```bash
# Write all four test files together — they fail until implementation lands:
Task: "Write tests/weather-codes.test.js"
Task: "Write tests/format.test.js"
Task: "Write tests/weather-api.test.js"
Task: "Write tests/cache.test.js"

# Then the three independent modules together:
Task: "Implement public/scripts/weather-codes.js"
Task: "Implement public/scripts/format.js"
Task: "Implement public/scripts/cache.js"
```

## Parallel Example: User Story 2

```bash
# All asset authoring is independent:
Task: "Author clear.svg, partly-cloudy.svg, cloudy.svg"
Task: "Author rain.svg, snow.svg, thunderstorm.svg"
Task: "Author fog.svg, unknown.svg"
Task: "Download press-start-2p.woff2 + OFL.txt"
Task: "Create favicon.svg"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1: Setup — T001–T004
2. Phase 2: Foundational — T005–T006
3. Phase 3: User Story 1 — T007–T019
4. **STOP and VALIDATE**: run `node --test tests/*.test.js` and quickstart V1, V4–V9
5. At this point the site correctly shows Tata's real 7-day forecast. It is plain, but it is
   complete, correct, and deployable — a genuine shippable increment per Constitution I

### Incremental Delivery

1. Setup + Foundational → shell loads
2. **+ US1 → MVP: a working, correct forecast** ✅ ship it
3. **+ US2 → the pixel-art identity** ✅ ship it
4. **+ US3 → comfortable on phones** ✅ ship it
5. Polish → attribution, accessibility, page weight, full validation

Each step leaves the site working; none breaks the one before.

---

## Implementation notes (recorded 2026-07-31)

Three things landed differently from how they were written here:

1. **Sprites are inline `<symbol>` defs in `public/index.html`**, not separate files in
   `public/assets/sprites/` as T020–T022 described. `plan.md` specified inline symbol defs, and
   same-document `<use>` is what lets sprites inherit the CSS palette; separate files would have
   needed hardcoded colours or an extra fetch per sprite. `public/assets/sprites/` was therefore
   never created.
2. **`DailyForecast` carries no `weekdayLabel`/`dateLabel`.** `data-model.md` listed them as
   stored fields, but `contracts/internal-modules.md` forbids `weather-api` from importing
   `format`. The labels are derived at render time instead; presentation strings belong to
   presentation. `data-model.md` has been corrected to match.
3. **`npm test` runs `node --test tests/*.test.js`**, not `node --test tests/`. The directory form
   resolves as a module path under Node 24 and fails with `MODULE_NOT_FOUND`. All docs were
   updated.

## Notes

- `[P]` marks tasks in different files with no incomplete dependencies
- Tests T007–T010 must be written and observed failing before T011–T019
- Nothing in this feature touches AWS, IaC, or deployment — out of scope by Constitution III
- `package.json` must still report zero dependencies when the feature is done; if a task seems to
  need one, that is a signal to reconsider the approach (Constitution V)
- Commit after each task or logical group; stop at any checkpoint to validate a story on its own
