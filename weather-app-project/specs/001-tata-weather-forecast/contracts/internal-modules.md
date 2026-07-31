# Internal Contract: Module Boundaries

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md)

Native ES modules, no bundler. The seam that matters: **pure modules** (§1–§3) hold all the logic
worth testing and touch neither the DOM nor the network; **impure modules** (§4–§6) stay thin.

---

## 1. `weather-codes.js` — pure

```js
/** @returns {WeatherCondition} Never throws; unmapped input yields the `unknown` category. */
export function conditionFromCode(wmoCode)

/** @type {readonly string[]} The 8 category names, for sprite preloading and tests. */
export const CATEGORIES
```

**Guarantees**: total function — every input, including `null`, `undefined`, `NaN`, strings, and
codes absent from the WMO table, returns a valid `WeatherCondition`. Never throws.

---

## 2. `format.js` — pure

```js
/** "Fri" — short English weekday from an ISO YYYY-MM-DD date. */
export function weekdayLabel(isoDate)

/** "31 Jul" — short display date. */
export function dateLabel(isoDate)

/** "28°" for 27.6; "-12°" for -11.5; "–" for null/undefined/NaN. */
export function temperatureLabel(celsius)

/** "Updated 5 minutes ago" / "Updated yesterday" — relative to now. */
export function lastUpdatedLabel(fetchedAtMs, nowMs)
```

**Guarantees**: date functions parse the ISO date as a **calendar date**, not an instant, so a
visitor in another timezone never sees the weekday shift by a day. `temperatureLabel` rounds
half away from zero and always appends `°` with no unit letter (Celsius is fixed by FR-004).

---

## 3. `weather-api.js` — normalization is pure, fetching is not

```js
/** Pure. Raw Open-Meteo JSON -> ForecastSet. Throws ForecastError on unusable payloads. */
export function normalizeForecast(rawJson, fetchedAtMs)

/** Impure. Fetches, then delegates to normalizeForecast. 10s timeout. */
export async function fetchForecast()

/** Error carrying a visitor-safe message; provider detail stays in `cause`. */
export class ForecastError extends Error
```

**Guarantees**: `normalizeForecast` is exported separately precisely so the padding, truncation,
and malformed-payload rules in [open-meteo-forecast.md](./open-meteo-forecast.md) can be tested
against fixtures with no network. It always returns exactly 7 days or throws.

---

## 4. `cache.js` — impure (`localStorage`)

```js
/** Fresh entry, or null. Never throws — a corrupt or unreadable entry reads as a miss. */
export function readCache(nowMs)

/** Stale-but-present entry, for the failed-fetch fallback. Never throws. */
export function readStaleCache()

/** Best-effort write. Never throws; a full or disabled store fails silently. */
export function writeCache(forecastSet)
```

**Guarantees**: no cache failure is ever visible to the visitor. Every path is wrapped in
try/catch, covering private browsing, disabled storage, and quota exhaustion.

---

## 5. `render.js` — impure (DOM)

```js
export function renderLoading(rootEl)
export function renderForecast(rootEl, forecastSet, { isStale })
export function renderError(rootEl)
```

**Guarantees**: each call fully replaces the root's content, so states can never visually overlap.
All text is set via `textContent` — never `innerHTML` with interpolated data. Deliberately
logic-free: it renders what it is handed and makes no decisions, which is what makes skipping
jsdom tests acceptable.

**Accessibility contract**: sprites are decorative (`aria-hidden="true"`) because the condition is
always present as adjacent text; the forecast list is a `<ul>` of `<li>` day cards; the state
container is `aria-live="polite"` so state changes are announced.

---

## 6. `main.js` — entry point

Orchestration only, no logic of its own:

```text
renderLoading
  → readCache(now)
      hit  → renderForecast(cached)                      [done]
      miss → fetchForecast()
               ok    → writeCache, renderForecast
               fail  → readStaleCache()
                         hit  → renderForecast(stale, { isStale: true })
                         miss → renderError
```

---

## Dependency rules

- Pure modules (`weather-codes`, `format`) import nothing.
- `weather-api` imports `weather-codes` only.
- `render` imports `format` only.
- `main` may import anything; **nothing imports `main`**.
- No module reaches for `window`, `document`, or `fetch` except `main`, `render`, `cache`, and
  `fetchForecast`. This is what keeps the tested surface runnable under plain `node --test` with
  no DOM shim.
