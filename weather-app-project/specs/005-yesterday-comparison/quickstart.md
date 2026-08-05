# Phase 1 Quickstart: Yesterday Comparison

**Feature**: 005-yesterday-comparison | **Date**: 2026-08-05

Twelve scenarios that prove the feature works and, as importantly, that it broke nothing. V6 is the one
that matters most: this feature changes how the seven-day window is anchored, and that change is invisible
until it is wrong.

## Prerequisites

Node 18+ and a browser. No install step — the project has zero dependencies.

```bash
npm test                                    # pure modules, no network
npm run serve                               # http://localhost:8000
```

Do **not** open `public/index.html` via `file://` — ES module imports are blocked on that scheme.

**A note on the dev server**: it applies no content-security policy. The deployed site permits exactly one
outbound host. Every scenario below therefore passes locally even if the implementation reached a second
host for yesterday's data, which is DC-001's whole point — V7 is the check that catches it.

---

## V1 — The line appears, and names its baseline

**FR-001, FR-002, FR-003 · US1**

1. `npm run serve`, open the page.
2. Without scrolling or clicking, read the current-conditions panel.

**Expect**: below the hero temperature, one sentence of the form `3° warmer than at this time yesterday`
or `3° colder than at this time yesterday`. Whole degrees. The words "warmer" or "colder" present. The
phrase "at this time yesterday" present — not a bare "than yesterday", which would read as a comparison
against the whole day.

**Also expect**: the hero temperature is still the largest thing on the page (FR-013).

---

## V2 — "About the same"

**FR-004 · US2**

Force a sub-half-degree difference — either wait for a day that obliges, or stub `previousTemperature` to
within 0.4 °C of `temperature` in the browser console before render.

**Expect**: `About the same as at this time yesterday`. **No number anywhere in the sentence.** A "0°
warmer" is a failure, not a rounding artefact.

---

## V3 — The difference is rounded, not the temperatures

**SC-003 · the arithmetic trap**

```bash
node --test tests/current.test.js
```

**Expect** the case `temperature: 39.4, previousTemperature: 38.6` to yield
`{direction: 'warmer', degrees: 1}`.

**Why this is the test to keep**: both values display as `39°`. Rounding the operands first gives a
difference of 0 and the sentence "about the same", which contradicts a real 0.8 °C change. Rounding last
is the only order that satisfies both FR-004 and SC-003.

**Also expect** `temperature: 38.6, previousTemperature: 39.1` (a difference of −0.5) to yield
`{direction: 'colder', degrees: 1}` — never `degrees: -0`, and never a direction with `degrees: 0`.

---

## V4 — Yesterday missing means nothing at all

**FR-005 · US2 · SC-004**

In the browser console, before render, remove the field:

```js
// with the forecast set in hand
forecastSet.current.previousTemperature = null;
```

**Expect**: no sentence, no dash, no "unavailable", no error text, **and no reserved empty space**. The
panel must be pixel-identical to how it renders today. Toggle between `null` and a number and watch the
panel: nothing below the hero temperature may shift position other than the sentence itself appearing.

Repeat with `previousTemperature` set to `-9999` (a sentinel).

**Expect**: identical — the plausibility bound treats it as unusable.

---

## V5 — No panel, no line

**FR-006**

Stub the whole `current` block to `null`, then separately stub `current.temperature` to `null`.

**Expect**: in both cases the panel is omitted entirely, as it is today, and no comparison sentence
appears anywhere on the page. The line never outlives the panel.

---

## V6 — The seven days still start today

**FR-012 · SC-006 · the regression this feature could cause**

1. Load the page.
2. Read the seven labels in the forecast bar.

**Expect**: the first tile is **today**, marked as today, and the last is today + 6. No past date appears.
Exactly seven tiles.

**Why this scenario exists**: `past_days=1` makes `daily.time[0]` yesterday. If the window is still
anchored on row zero, the bar shows yesterday through day five, marks yesterday as today, and silently
drops the seventh day — with no error in the console and every unit test still passing. Verified live on
2026-08-05: the daily block goes from 7 rows starting `2026-08-05` to 8 rows starting `2026-08-04`.

**Also run**:

```bash
node --test tests/weather-api.test.js
```

**Expect** coverage of all three resolution steps — anchored from `current.time`, from
`utc_offset_seconds`, and the `daily.time[0]` fallback — and a `past_days`-shaped fixture yielding seven
days beginning with today.

---

## V7 — Still exactly one request, still one host

**FR-008, FR-009 · SC-002 · DC-001**

1. Open DevTools → Network, filter XHR/fetch.
2. Hard-reload with `localStorage` cleared.

**Expect**: **exactly one** request for weather data, to `api.open-meteo.com`, carrying `past_days=1`.

**Then reload again without clearing storage.** Expect **zero** requests — the cache serves it.

**The failure this catches**: a second request to any host, and in particular an observations archive
fetched to make yesterday's value a "real measurement". That is forbidden by FR-008 and would be blocked
by the deployed CSP while working perfectly here.

---

## V8 — Old cached records are discarded

**FR-018**

1. Load the page on the current build so a v6 record is written.
2. In the console, rename the key to `tata-weather-forecast-v5` and reload.

**Expect**: a fresh network request, not a render from the old record. A v5 record carries a
`CurrentConditions` with no `previousTemperature`, and serving it would show a panel with no line for up
to 30 minutes — indistinguishable from "yesterday was genuinely unavailable", which is the one outcome
that has to mean what it says.

---

## V9 — 320 pixels

**FR-016 · VS-005 · SC-007 · US3**

DevTools → responsive mode → width 320.

**Expect**: the sentence fully readable, wrapping onto a second line if it needs to. No horizontal page
scrollbar. No clipped or truncated text. The hero temperature uncropped and still dominant — including at
its widest rendering, a negative two-digit value with its unit.

Repeat at 1920.

---

## V10 — Screen reader

**FR-014 · SC-008 · US3**

Navigate to the panel with VoiceOver / NVDA / Orca.

**Expect**: the sentence announced as part of the current-conditions region, as a complete statement. Not
a bare number. Not an isolated fragment detached from the panel's heading.

**Expect no announcement on load beyond the panel's own** — there is no `aria-live` here, deliberately.
The line changes only when the page reloads its data.

---

## V11 — No new focus stops

**FR-015 · SC-009**

Tab through the whole page, counting stops. Compare against the same count on `main`.

**Expect**: identical. The line carries no controls.

---

## V12 — It does not claim to be a measurement

**FR-020 · R2**

```bash
grep -rniE 'measur|observ|actual' public/scripts/format.js
```

**Expect**: no match introduced by `comparisonLabel`, and no such word in any string this feature renders.

**Why**: the previous day's values are the pinned model's hindcast, not observations. Four models return
four different temperatures — 38.7 °C to 39.8 °C — for the same past hour, which a measurement could not
do. The sentence claims a difference, which is true, and says nothing about provenance, which is the only
honest option available.

---

## Regression sweep

```bash
npm test
```

**Expect**: all suites green, including the four untouched ones. Then, by eye on the running page:

- the 7-day bar, daily detail table and hourly strip unchanged in content, layout and behaviour (FR-011)
- selecting a different day still works, and the chosen hour still carries over between days (003)
- the panel's existing eight values, its sprite, its timestamp and its staleness notice all unchanged (004)
