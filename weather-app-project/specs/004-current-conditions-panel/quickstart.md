# Quickstart: validating the Current Conditions Panel

**Feature**: 004-current-conditions-panel | **Date**: 2026-08-04

Twelve scenarios. V1–V4 prove the feature; V5–V9 prove it degrades honestly; V10–V12 prove it did not
break what already worked.

## Prerequisites

```bash
cd weather-app-project
npm test                      # node --test over tests/*.test.js — must pass before and after
npx serve public              # or any static server; the page needs no build step
```

Two things are worth knowing before you start:

- **The page fetches once and caches for 30 minutes.** Almost every scenario below needs a clean
  state. Clear it in the console between runs:
  `localStorage.removeItem('tata-weather-forecast-v5')`
- **The panel changes only on a data load.** If nothing is happening, you are looking at a cached
  render — clear storage and reload.

---

## V1 — The panel exists and answers the question (FR-001, FR-002, FR-003, SC-001)

1. Clear storage, load the page.
2. **Without scrolling or clicking**, confirm a current-conditions panel sits above the 7-day bar.
3. Confirm it shows: current temperature, a weather sprite, the condition in words, feels-like
   temperature, wind speed, wind direction, precipitation, humidity — eight values, no more.
4. Confirm the current temperature is visibly the largest number on the page — larger than any
   temperature in the forecast bar.
5. Confirm every value carries a plain-language label and a unit (`°`, `km/h`, `mm`, `%`).

**Expected**: the panel answers "what is it like now" before any interaction.

---

## V2 — The observation is stamped, and the stamp is the observation's (FR-005, FR-006, SC-003)

1. Clear storage, load the page. Note the panel's stated observation time.
2. In the console, compare it against the source:
   `JSON.parse(localStorage.getItem('tata-weather-forecast-v5')).forecastSet.current.time`
3. Confirm the displayed time is the `HH:MM` of that value — **not** the current wall-clock time.
4. Wait two minutes and reload (still within the cache window). Confirm the stamp has **not** moved.

**Expected**: the stamp names when the reading was taken. It is a property of the data, so a reload
against the same saved copy shows the same time.

**Why this matters**: the natural bug is stamping render time, which makes a 40-minute-old reading
claim to be current. That is the single failure this feature exists to prevent.

---

## V3 — Stale readings say so (FR-011, VS-005, SC-004)

Age is hard to reach by waiting. Force it:

```js
const k = 'tata-weather-forecast-v5';
const e = JSON.parse(localStorage.getItem(k));
// push the observation 45 minutes into the past, in the provider's frame
const t = new Date(Date.parse(e.forecastSet.current.time + 'Z') - 45*60*1000);
e.forecastSet.current.time = t.toISOString().slice(0,16);
e.expiresAt = Date.now() + 60_000;      // keep the entry fresh so it is served
localStorage.setItem(k, JSON.stringify(e));
location.reload();
```

1. Confirm the panel now carries an explicit statement that the reading is not current.
2. Confirm that statement is **separate** from the timestamp — not merely an older number.
3. Confirm it is distinguishable without relying on colour (VS-005): the sentence itself is the cue.
4. Re-run with 10 minutes instead of 45. Confirm **no** stale statement appears.

**Expected**: the notice fires past 30 minutes and stays quiet below it (research R2).

---

## V4 — Night sprites (FR-015, SC-010)

`is_day` cannot be forced by waiting either. Force it:

```js
const k = 'tata-weather-forecast-v5';
const e = JSON.parse(localStorage.getItem(k));
e.forecastSet.current.isDay = false;
e.forecastSet.current.condition = { category:'clear', label:'Clear sky', spriteId:'weather-clear' };
localStorage.setItem(k, JSON.stringify(e));
location.reload();
```

1. Confirm the panel shows a **moon**, not a sun.
2. Repeat with `category:'partly-cloudy'`, `spriteId:'weather-partly-cloudy'` — confirm the
   moon-behind-cloud variant.
3. Repeat with `category:'rain'`, `spriteId:'weather-rain'` — confirm the **existing** rain sprite,
   unchanged.
4. Set `isDay = null` with a clear condition — confirm the **sun**, not the moon.
5. Confirm the sprite recolours with the theme rather than carrying its own colours.

**Expected**: night variants for clear and partly-cloudy only; a missing daylight signal falls to
daytime (step 4 — `!isDay` instead of `isDay === false` fails exactly here).

---

## V5 — No current data at all (FR-010, FR-012, SC-005)

```js
const k = 'tata-weather-forecast-v5';
const e = JSON.parse(localStorage.getItem(k));
e.forecastSet.current = null;
localStorage.setItem(k, JSON.stringify(e));
location.reload();
```

1. Confirm **no panel** appears — not an empty one, not a panel of dashes.
2. Confirm the 7-day bar, the daily detail table and the hourly strip all work exactly as before.
3. Repeat with `current` set to `"nonsense"` and to `[]`. Same result, no console error.

**Expected**: the page falls back to exactly what it is today. A missing panel costs the panel and
nothing else.

---

## V6 — Missing temperature versus missing anything else (FR-009, R10)

1. Set `e.forecastSet.current.temperature = null`, reload. Confirm the **whole panel is omitted** —
   a hero-sized `–` is worse than no panel.
2. Restore it; set `humidity = null` instead. Confirm the panel **renders**, with humidity shown as
   `–` in its labelled row, and every other value intact.
3. Confirm the missing row is not dropped, and not shown as `0%`.

**Expected**: temperature is the dividing line. Everything below it degrades per-value.

---

## V7 — Zero is a measurement, not a gap (FR-009, SC-009)

1. Set `windSpeed = 0`, `precipitation = 0`, `temperature = 0`, `humidity = 0`. Reload.
2. Confirm the panel reads `0 km/h`, `0 mm`, `0°`, `0%` — **not** `–` for any of them.
3. Set the same four to `null`. Confirm all four now read `–`.

**Expected**: calm, dry and freezing are things we know. This is the same discipline the daily and
hourly detail already hold, and the bug is invisible in ordinary weather.

---

## V8 — No forecast values leak into the panel (FR-013, SC-009)

1. Confirm the panel shows **no** "chance of rain" row. Precipitation is in millimetres, measured.
2. Set `e.forecastSet.current.humidity = null` and reload. Confirm the row reads `–` and has **not**
   been backfilled from `days[0].hours[…].humidity`.
3. Compare the panel's temperature against the hourly strip's tile for the same hour. They may
   differ — confirm the page makes clear one is observed and one forecast (FR-014), so the difference
   does not read as a bug.

**Expected**: every panel value is an observation or a `–`. Never a forecast wearing an
observation's label.

---

## V9 — Provider unreachable (FR-012, US2 scenario 4)

1. Load the page once so a saved copy exists.
2. Open DevTools → Network → Offline. Clear only the expiry:
   `const e=JSON.parse(localStorage.getItem('tata-weather-forecast-v5')); e.expiresAt=0; localStorage.setItem('tata-weather-forecast-v5',JSON.stringify(e));`
3. Reload. Confirm the existing "Showing a saved forecast" notice appears **and** the panel renders
   with its own observation time from the saved data.
4. Now clear storage entirely while still offline and reload. Confirm the existing
   unavailable-forecast message stands alone with **no** panel.

**Expected**: both messages can coexist — they state different facts (couldn't reach the provider vs
this reading is old) and neither suppresses the other.

---

## V10 — Nothing below the panel changed (FR-012)

1. Select several days in the bar. Confirm the daily detail table updates as before.
2. Choose several hours. Confirm the hour panel updates, the strip does not move, and the tile you
   touched stays under your finger.
3. Confirm the panel itself **does not change** when you select a day or an hour.
4. Tab through the whole page. Confirm the panel adds **no** focus stop (FR-017, SC-008).

**Expected**: the panel is inert. 002 and 003 behave identically to before.

---

## V11 — Narrow screens and assistive tech (FR-016, FR-018, SC-006, SC-007)

1. Resize to 320px. Confirm the panel is fully readable, nothing clipped, and the **page** never
   scrolls sideways.
2. Force a wide value: `temperature = -18.6`. Confirm the hero renders `-19°` uncropped at 320px
   (VS-006).
3. With a screen reader, confirm the panel is announced as current conditions for Tata, distinctly
   from the forecast below.
4. Confirm each value is announced as a labelled pair with its unit, never a bare number.
5. Confirm the panel is **not** announced on page load as a live region (data-model §8).
6. Check 1920px too.

---

## V12 — Cache migration (FR-020, R9)

1. Confirm the key in DevTools → Application → Local Storage is `tata-weather-forecast-v5`.
2. Write a v4-shaped entry by hand — old key, `schemaVersion: 4`, no `current` — and reload.
3. Confirm it is **ignored**, a fresh fetch happens, and a v5 entry replaces it.
4. Confirm a v5 entry whose `current` is `null` is **kept and served**, not rejected (data-model §5).
5. Confirm `TTL_MS` is still 30 minutes — this feature does not change retention.

**Expected**: the bump is the migration. Step 4 is the one to watch: rejecting a null-`current` entry
would throw away a good seven-day forecast over a missing panel.

---

## Unit tests

```bash
npm test
```

| File | Covers |
|---|---|
| `tests/current.test.js` **NEW** | `observationAgeMs` across timezones and the midnight boundary; negative clamp; null inputs; `isObservationStale(null) === false`; threshold edges at 29/30/31 min; `spriteForCurrent` for all eight categories × `true`/`false`/`null` |
| `tests/weather-api.test.js` extend | `current` present / absent / null / malformed / non-object; per-field null and non-number; `0` preserved; `time` kept unsliced; `is_day` 1/0/absent → true/false/null |
| `tests/cache.test.js` extend | v5 constants; a v4 entry is discarded; a v5 entry with `current: null` survives |
| `tests/format.test.js` | **unchanged** — if this file needs an edit, research R7 was wrong |

`render.js` gets no tests, per the existing convention: it is logic-free and renders what it is
handed. Everything that can be wrong lives in `current.js` and `weather-api.js`.

---

## Definition of done

- [ ] `npm test` passes; `tests/current.test.js` exists
- [ ] V1–V12 all pass
- [ ] `format.js` and `weather-codes.js` are untouched
- [ ] One request per data load — confirm in the Network tab that selecting days and hours issues none
- [ ] No `infra/` or `.github/` file modified
