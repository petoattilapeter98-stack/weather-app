---

description: "Task list for City Search"
---

# Tasks: City Search

**Input**: Design documents from `/specs/006-city-search/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. This project's established convention is that every pure module carries
`node --test` coverage and `render.js` carries none — it is deliberately logic-free. Two new pure
modules and three changed ones are in scope, so test tasks are part of the design rather than an
optional extra.

**Organization**: Grouped by user story so each can be implemented, tested, and shipped
independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Every task names its exact file path

## Path Conventions

Flat static site. Application source under `weather-app-project/public/`, tests under
`weather-app-project/tests/`. Those paths are relative to `weather-app-project/`. No build step, no
bundler — files ship exactly as written (DC-003).

**One exception**: `infra/cdn.tf` is at the **repository root**, a sibling of `weather-app-project/`.
It is the only task outside the application tree and the only one not managed by Spec Kit — see
Phase 2.

---

## Phase 1: Setup

**Purpose**: Establish a known-good baseline, and confirm the external contracts still hold before
building on them

- [X] T001 Run `npm test` from `weather-app-project/` and confirm all existing suites pass, recording the baseline test count before any change
- [X] T002 [P] Re-verify the geocoding contract in `specs/006-city-search/contracts/open-meteo-geocoding.md` by requesting `https://geocoding-api.open-meteo.com/v1/search?name=Tata&count=10&language=en&format=json` and confirming: 10 results, the Hungarian Tata first with `latitude` exactly `47.65289` and `longitude` exactly `18.31838`, and that a nonsense query returns HTTP 200 with **no `results` key at all** (research R2, R6)
- [X] T003 [P] Re-verify the model pin away from Hungary per research R1 by requesting the production forecast URL with Tokyo's coordinates and `timezone=auto`, confirming 8 daily rows, 192 hourly rows, zero `uv_index` nulls, and a complete `current` block

**Checkpoint**: Baseline green, both external contracts still hold

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Make the deployed page capable of showing *a place* rather than *Tata*, and remove the
production-only trap before any code depends on it. No user story can begin until this phase is
complete.

> **T004 and T005 are complete.** Shipped alone in PR #11 (merged `588ed62`) and applied
> 2026-08-07; `connect-src` on the live site now names both hosts and the site returns 200.

**⚠️ CRITICAL — T004 and T005 ship alone, merged and applied before any application code.** Adding a
host to `connect-src` is backward compatible: nothing currently deployed calls the geocoding host,
and no existing behaviour depends on its absence. Shipping it first *removes* DC-002's trap rather
than managing it — there is no window in which the search code exists and the policy does not. The
local dev server sends no CSP, so no later task can catch this (plan § Sequencing).

- [X] T004 Add `https://geocoding-api.open-meteo.com` to the `connect-src` directive in `infra/cdn.tf` (repository root, line 29), extending the existing allowance rather than rewriting it — `infra/CLAUDE.md:50` pins the `api.open-meteo.com` entry as a must-keep invariant. Update the explanatory comment above the policy (currently naming only the Open-Meteo forecast call) to name both hosts, and record the decision in `infra/README.md`. Follow the project's Terraform convention: plan, review the diff, then apply. **This is not Spec Kit-managed and must be its own commit.**
- [X] T005 Verify the allowance is live before proceeding: `curl -sI https://weather.wisebeers.com/ | grep -i content-security-policy` must show `connect-src` naming **both** `https://api.open-meteo.com` and `https://geocoding-api.open-meteo.com`, and the deployed site must still load its forecast (quickstart §7)
- [X] T006 [P] Create `public/scripts/place.js` exporting `DEFAULT_PLACE` (the literal in data-model §1 — Tata, Hungary, Komárom-Esztergom, 47.65289, 18.31838), `placeKey(place)` returning `` `${latitude},${longitude}` ``, and the display-label helpers for the match list and the location line (region omitted when null)
- [X] T007 [P] Create `tests/place.test.js` covering: `placeKey` at full sent precision; `placeKey(DEFAULT_PLACE)` equalling the key derived from a geocoded Hungarian Tata record (research R6); labels with and without a region
- [X] T008 Convert `FORECAST_URL` in `public/scripts/weather-api.js` into `forecastUrl(place)`, substituting `latitude`/`longitude` from the place and replacing `&timezone=Europe%2FBudapest` with `&timezone=auto`. Every other parameter — all `daily`, `hourly` and `current` field lists, `forecast_days=7`, `past_days=1`, `models=gfs_seamless` — and every explanatory comment stays exactly as written (contract § Forecast request)
- [X] T009 Replace the `LOCATION_NAME` constant with the requested `Place` on the returned set in `public/scripts/weather-api.js`: `normalizeForecast(rawJson, fetchedAtMs, place)` sets `place` where `location` was, and `fetchForecast(place, options)` passes it through. Leave `utcOffsetSeconds` untouched — it changes meaning, not type or handling (data-model §3)
- [X] T010 Extend `tests/weather-api.test.js` for the new signature: URL carries the given coordinates and `timezone=auto`; the pinned model and both field lists are unchanged; `ForecastSet.place` is the place that was requested. Existing normalisation cases must keep passing with a place argument threaded through
- [X] T011 Rework `public/scripts/cache.js` to the per-place map of data-model §5: bump `CACHE_KEY` to `tata-weather-forecast-v7` and `SCHEMA_VERSION` to 7, store `{ schemaVersion, places: { "<lat>,<lon>": { expiresAt, forecastSet } } }`, cap at 8 places evicting the oldest `expiresAt` on write, and take a place argument on `readCache`, `readStaleCache` and `writeCache`. Add the `v6 -> v7` line to the version-history comment explaining that a v6 entry carries `location` and Budapest's offset, so it must be discarded rather than shown against another city. Keep `TTL_MS` at 30 minutes
- [X] T012 Extend `tests/cache.test.js`: two places stored and neither returns the other's set (SC-009); a miss for place A **never** falls back to place B, on the stale path as well as the fresh one; a 9th place evicts the oldest; a v6-shaped entry is discarded (FR-016); storage-unavailable and quota-exceeded paths still degrade to a miss
- [X] T013 Thread `DEFAULT_PLACE` through `public/scripts/main.js` so the existing load path calls `readCache(place)`, `fetchForecast(place)` and `writeCache(place, set)`, and `public/scripts/render.js` reads `forecastSet.place` where it read `location`. No search, no UI change — the page must behave exactly as it did before this feature
- [X] T014 Regression gate: run `npm test`, then load `npm run serve` and confirm the page is byte-for-byte the same experience as the pre-feature build — Tata's forecast, one request, correct times, day and hour selection working, no console warnings. **A cached v6 entry must be discarded and refetched, not rendered**

**Checkpoint**: The page shows a `Place` that happens to be Tata, the deployed CSP permits the search
host, and nothing a visitor can see has changed. User stories can now begin.

---

## Phase 3: User Story 1 - Look up another city (Priority: P1) 🎯 MVP

**Goal**: A visitor types a city name, submits, picks from the matches, and the whole page — current
conditions, 7-day bar, daily detail, hourly strip, and every surface that names the place — becomes
that city's weather, in that city's local time.

**Independent Test**: Search for "Vienna", pick the Austrian result, and confirm every part of the
page describes Vienna. Reload and confirm Tata returns.

### Tests for User Story 1

- [X] T015 [P] [US1] Create `tests/geocode.test.js` covering the normalisation core: a well-formed payload maps to `Place[]`; **an absent `results` key yields `status: 'empty'` rather than throwing** (research R2 — the defect this feature is most likely to ship); an empty `results` array yields the same; records missing any of `name`, `country`, `latitude`, `longitude` are dropped individually while the rest of the list survives; a record with `admin1: null` is kept with its region omitted; malformed JSON yields `status: 'failed'`

### Implementation for User Story 1

- [X] T016 [US1] Create `public/scripts/geocode.js` with a pure `normalizeSearch(rawJson)` returning the discriminated union of data-model §2 (`'ok' | 'empty' | 'failed'`), keeping only the six fields the contract lists and discarding `id`, `population`, `postcodes`, `elevation`, `feature_code` and the `*_id` fields. Treat absent and empty `results` identically
- [X] T017 [US1] Add the impure `searchPlaces(query, options)` wrapper to `public/scripts/geocode.js`, building the contract URL with `count=10&language=en&format=json`, capping results at ten at the provider rather than by slicing the response (FR-007) and requesting English (FR-021), applying `AbortSignal.timeout(REQUEST_TIMEOUT_MS)` for the shared 10-second bound (FR-011a), and keeping the three-layer failure ladder `fetchForecast` uses — network/timeout, then `!response.ok`, then a `try/catch` around `response.json()`, which is what converts a rate-limited empty-bodied 200 into a clean failure (research R9). No retry. No custom headers
- [X] T018 [US1] Add the search form to the masthead in `public/index.html`: a real `<form>` with a labelled text input and a submit control, placed above `#forecast-root` and inside `.masthead` (FR-001, VS-001). Give the `<h1>`, the location line and the `<meta name="description">` ids so the identity updates of T022 can target them
- [X] T019 [US1] Add `renderResults(el, places)` to `public/scripts/render.js`, building the match list with `textContent` only and one `data-place-key` attribute per entry so a delegated listener can resolve a choice. Never auto-select, including when exactly one place is returned (FR-005, SC-002)
- [X] T020 [US1] Wire submit handling in `public/scripts/main.js`: `preventDefault()` on the form's submit event (research R8), trim the query, reject anything under 2 characters without issuing a request (FR-004), then call `searchPlaces` and render the outcome. A search is issued on submission alone — never on a keystroke, on focus, or on a timer (FR-003). Increment and capture a monotonic `searchToken`, applying a response only if it still matches on arrival (FR-014, data-model §6)
- [X] T021 [US1] Wire match selection in `public/scripts/main.js` as a delegated listener on the results container: resolve the chosen `Place`, set `currentPlace`, clear the results, then run the existing cache-then-fetch ladder for that place and re-render. **Guard the forecast request with the same `searchToken`** — it is the slower of the two requests and the one whose late arrival would replace a city the visitor has since moved on from (data-model §6)
- [X] T022 [US1] Update all six identity surfaces from `forecastSet.place` (data-model §4, FR-008a, SC-011): `document.title`, the `<meta name="description">` content, `.masthead__title`, `.masthead__location`, the current-panel heading, and the observation stamp in `public/scripts/render.js:382`. **The stamp's timezone label comes from the place name — never from `timezone_abbreviation`, which returns `GMT+9` rather than `JST`** (research R5)
- [X] T023 [US1] Style the search bar in `public/styles/theme.css` and `public/styles/layout.css` so it reads as part of the masthead rather than a control bolted above it, using the existing limited palette and pixel typeface with no smoothing or gradients (VS-001), and distinguish the search area from the weather content by more than colour alone (VS-002)
- [X] T024 [US1] Verify quickstart §2, §3 and §4 by hand: Tata on load with zero geocoding requests until a submit; a Vienna search switching every surface; **Tokyo, Lima and Reykjavík showing their own local times**, re-checked under `TZ=Australia/Sydney npm run serve` to prove the visitor's zone never leaks in (FR-009, SC-004); and exactly one forecast request per city shown (SC-010). Time the Vienna run from a cold load to Vienna's current conditions being readable, confirming it completes in **under 15 seconds** and takes **no more than 3 interactions** — type, submit, choose (SC-001, FR-002, SC-005)

**Checkpoint**: The feature works end to end for a visitor who types a name that matches.

---

## Phase 4: User Story 2 - Tell matches apart, and know when there are none (Priority: P2)

**Goal**: Ambiguous names are distinguishable rather than a coin flip, and every non-match outcome —
nothing found, search failed, forecast failed — is stated plainly while the weather already on screen
is left exactly as it was.

**Independent Test**: Search "Tata" and confirm ten distinguishable results with Hungary among the
first four; search a nonsense string and confirm an explicit "nothing found" message with the
previous city still on screen.

### Implementation for User Story 2

- [X] T025 [P] [US2] Render each match with its name, country, and region where the provider supplies one, in `public/scripts/render.js` (FR-006). Never a bare name repeated, and never deduplicated — two places identical in name and country are both shown, as "Munich" and "München" live in Germany (research R3, Edge Cases). Every match must be distinguishable by what is shown (SC-002)
- [X] T026 [US2] Add `renderSearchStatus(el, state)` to `public/scripts/render.js` covering the in-progress, no-matches and failure messages as three distinct visible states (FR-010, FR-011, FR-013), each perceivable by more than colour alone (VS-003)
- [X] T027 [US2] Handle the `'empty'` and `'failed'` outcomes in `public/scripts/main.js` so that **the weather currently on the page is left untouched in both cases** — not blanked, not replaced, not re-rendered (FR-010, FR-011, SC-006)
- [X] T028 [US2] Show the in-progress indicator from submission until an outcome is rendered in `public/scripts/main.js`, and ensure it cannot outlive the 10-second bound — the timeout resolves into the failure path, so the indicator is never left spinning with no outcome (FR-011a, FR-013)
- [X] T029 [US2] Handle a chosen city whose forecast fails, in `public/scripts/main.js`: name the city that failed and leave the search bar usable so another search can be made without a reload (FR-012). Distinct from a *search* failure, which never names a city
- [X] T030 [US2] Reject empty, whitespace-only and single-character submissions in `public/scripts/main.js` without issuing a request, telling the visitor what is needed for the too-short case and changing nothing at all for the empty case (FR-004, US2 §5, Edge Cases)
- [X] T031 [US2] Style the match list and the three status messages in `public/styles/theme.css` and `public/styles/layout.css`, in the existing pixel-art language (VS-001, VS-003)

**Checkpoint**: Ambiguous and failing searches behave correctly; US1 and US2 both work independently.

---

## Phase 5: User Story 3 - Search from any device, by any means (Priority: P3)

**Goal**: A visitor on a 320-pixel phone, on a keyboard, or with a screen reader completes the same
search and reaches the same result — without regressing the page's established accessibility.

**Independent Test**: At 320 pixels, complete a search with the keyboard alone; with a screen reader,
confirm the search bar, the results and the outcome of a search are all announced.

### Implementation for User Story 3

- [X] T032 [P] [US3] Label the search input to assistive technologies as a city search, and announce each match with the country that distinguishes it, in `public/index.html` and `public/scripts/render.js` (FR-018)
- [X] T033 [US3] Announce every search outcome — match count, no matches, failure — through a status region in the masthead, outside `#forecast-root` so it does not nest inside the existing live region (FR-018, SC-008)
- [X] T034 [US3] Make the search bar and its results fully operable by keyboard alone in `public/index.html` and `public/scripts/render.js`, with focus order coherent from the input through the submit control to the matches (FR-019). The real `<form>` supplies Enter-to-submit with no hand-written key handling (research R8)
- [X] T035 [US3] On a match being chosen, clear the list and move focus to the updated weather content in `public/scripts/main.js` and `public/scripts/render.js`, giving the target `tabIndex = -1` so it is programmatically focusable but never a tab stop — the pattern `render.js:253-255` already uses for the hour panel, which is what keeps 004's FR-017 intact (FR-019a)
- [X] T036 [US3] Ensure the focus target rendered by `public/scripts/render.js` carries an accessible name identifying the newly shown city, so the focus move itself is the announcement (FR-019a, SC-011)
- [X] T037 [US3] **Clear the deferred `aria-live` flags before a city switch re-renders** in `public/scripts/render.js`: delete `dataset.live` and remove the `aria-live`/`aria-atomic` attributes from the daily-detail and hour-detail regions, so a switch is treated like a first render rather than firing both regions on top of the focus move. Without this a screen-reader user who clicked a day before searching gets three overlapping announcements instead of one (research R10, FR-018)
- [X] T038 [US3] Make the search bar and results usable with no horizontal page scrolling from 320 to 1920 pixels in `public/styles/layout.css` (FR-020, SC-007), wrapping rather than truncating a long country beside a long name (VS-004) — check with `Bandar Seri Begawan`
- [~] T039 [US3] **Automated half done** (`tests/browser/us3-access.mjs` A1–A7: labelling, live-region placement, the full keyboard path, focus landing on `.current` announcing the city, `tabindex="-1"` not becoming a tab stop, and the R10 ordering check). **The listening half is still manual** — a real screen reader confirming the announcements are intelligible, not merely present. Verify quickstart §5 by hand: the full keyboard path with no pointer; focus landing on the weather content and not being a tab stop; and **the R10 ordering check — load, click a day, *then* search and pick, confirming one announcement rather than three**
- [~] T040 [US3] **Automated half done** (`us3-access.mjs` A8/A9 at all five widths: no visible overflow, controls usable, a long name wrapping rather than truncating; `us2-outcomes.mjs` O12 confirms each outcome carries a non-colour glyph). **A human greyscale eye-check remains.** Verify quickstart §6 at 320, 375, 768, 1280 and 1920 pixels, including a greyscale pass confirming the in-progress, no-matches and failure states are distinguishable without colour (VS-002, VS-003)

**Checkpoint**: All three user stories independently functional; no accessibility regression.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T041 [P] Verify the failure paths of quickstart §8: offline search, a stalled connection abandoned at 10 seconds, a failed forecast after a chosen match, and two searches submitted in quick succession where only the second's result is applied — including the variant that picks a match then immediately searches again, which exercises the token on the forecast request
- [X] T042 [P] Confirm the request budget of SC-003 and SC-010 with the Network panel filtered to `open-meteo`: zero geocoding requests until a submit, exactly one per submission, exactly one forecast request per place shown, and a session that never searches making exactly the requests it made before this feature. Then, still on a searched city, select a day and an hour and confirm the 7-day bar, daily detail and hourly strip behave exactly as they do on Tata — same panels, same current-hour highlighting, same reveal-and-scroll behaviour, zero further requests. T014 proves this for Tata only; FR-022 requires it "for whichever place is shown" (FR-022)
- [X] T043 Review the module comments added across `public/scripts/geocode.js`, `place.js`, `weather-api.js` and `cache.js` against the codebase's established density, ensuring each records *why* rather than *what* — in particular the absent-`results` contract (R2), the `timezone_abbreviation` rejection (R5), the coordinate-identity choice (FR-015a, R6) and the cache cap (R7)
- [X] T044 Run `npm test` and confirm every suite passes, including the four new or extended files, with no test skipped
- [X] T045 Re-run every section of `specs/006-city-search/quickstart.md` end to end and tick its "Done when" list
- [ ] T046 **Final production check after deploying the application code**: on the live site, search a city and confirm zero CSP violations in the console and a working forecast (quickstart §7). This is the only check that exercises DC-001 against the real policy

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS all user stories**
- **User Stories (Phases 3–5)**: All depend on Phase 2. Intended sequentially in priority order
- **Polish (Phase 6)**: Depends on the user stories being complete

### The one hard ordering constraint

**T004 → T005 → everything else.** The infrastructure allowance is merged and applied *alone*, and
verified live, before any application code that needs it exists. This is a deployment ordering, not
just a task ordering: it is the whole mitigation for DC-002, and nothing later in the list can
substitute for it because the local dev server sends no CSP.

### User Story Dependencies

- **US1 (P1)**: Depends on Phase 2 only. Delivers the feature on its own
- **US2 (P2)**: Depends on Phase 2; builds on the search path US1 establishes. Its `'empty'` and
  `'failed'` branches already exist in `geocode.js` from T016 — US2 gives them their visible
  treatment, so it can be developed against a stubbed outcome if US1 is not finished
- **US3 (P3)**: Depends on Phase 2; touches the markup and render paths US1 and US2 create. T037's
  live-region reset depends on the switch path from T021

### Within Each User Story

- Tests before the module they cover, where both exist in the same phase
- Pure cores before their impure wrappers (`normalizeSearch` before `searchPlaces`)
- Data path before render before wiring
- Story complete and checkpointed before moving to the next priority

### Parallel Opportunities

- T002 and T003 (two independent live contract checks)
- T006/T007 (new module and its test) alongside T008–T010, different files
- T025 and T032 open their phases in parallel with other work in the same phase
- T041, T042 in Phase 6
- **Not parallel**: T008–T014 form a chain through `weather-api.js`, `cache.js` and `main.js`;
  T020–T022 all edit `main.js` and `render.js`

---

## Parallel Example: Phase 2

```bash
# After T004/T005 have shipped alone, these two are independent:
Task: "Create public/scripts/place.js with DEFAULT_PLACE, placeKey and label helpers"
Task: "Create tests/place.test.js covering key precision and the R6 equality"
```

---

## Implementation Strategy

### MVP scope

Phase 1 + Phase 2 + Phase 3 (US1). That delivers a page that can show any city in the world, with
Tata as the default — which is the feature as the visitor would describe it. US2 and US3 harden it.

The MVP is genuinely shippable but **thin on failure handling**: without US2 an ambiguous search
shows bare names, and a failed search has no message. Judge whether that is acceptable to deploy
rather than assuming the P1 label means "ready for visitors".

### Incremental delivery

1. **T004–T005 alone** → the CSP allowance is live, and the trap is gone before there is code to trip on it
2. Phase 2 complete → the page shows a `Place`, visitor sees no change, regression proven by T014
3. US1 → search works end to end → validate → deploy (MVP)
4. US2 → ambiguity and failures handled → validate → deploy
5. US3 → keyboard, screen reader, 320 px → validate → deploy

Each step leaves the page shippable. Phase 2 is the one with no visible payoff and the highest
regression risk, which is why T014 gates it.

---

## Notes

- **T004 is not Spec Kit-managed.** It follows the project's Terraform convention (plan, review,
  apply, decision recorded in `infra/README.md`) and belongs in its own commit. Spec Kit is
  coordinating the ordering here, not authoring the change
- Two spec statements were corrected during planning from live data — "Tata" matches 21 places, not
  four, and the provider returns `Zurich`/`Krakow` rather than the local spellings. Tasks reflect the
  corrected text (plan § Spec Amendments)
- [P] tasks = different files, no dependencies on incomplete tasks
- Commit after each task or logical group
- Stop at any checkpoint to validate a story independently
