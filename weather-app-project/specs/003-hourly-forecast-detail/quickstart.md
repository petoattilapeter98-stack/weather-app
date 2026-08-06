# Quickstart: Validating Hourly Detail for the Selected Day

**Feature**: `003-hourly-forecast-detail` | **Date**: 2026-08-03

Runnable checks that prove the feature works. Scenarios map to spec requirements; each names what
must be true. `V1`–`V12` are the acceptance pass.

## Prerequisites

```bash
cd weather-app-project
npm test          # Node 18+; no install step, zero dependencies
npm run serve     # http://localhost:8000
```

Do **not** open `public/index.html` over `file://` — ES module imports are blocked on that scheme
and the page will not boot.

---

## V1 — Unit tests pass

```bash
npm test
```

**Expect**: all files green, including the new `tests/hours.test.js`. Covers the carry-over rule,
nearest-hour fallback and its earlier-hour tie-break, empty `hours`, a non-finite offset, grouping by
date prefix, and the `0`-versus-`null` boundary.

*(FR-010, FR-016, FR-024)*

---

## V2 — The strip appears, below the daily table

Load the page.

**Expect**: below the day's detail table, a horizontal strip of hour tiles for today. Each tile shows
**exactly four things** — hour, sprite, temperature, rain chance. Nothing else. The daily table above
is unchanged and still fully visible.

*(FR-001, FR-002, FR-003, FR-005)*

---

## V3 — Today opens at the current hour, with the past dimmed

Load the page and look at the strip without scrolling it.

**Expect**: the current hour is visible without any scrolling, and is marked as chosen. Hours earlier
today are visibly dimmer but still readable. The hour panel below already shows nine values — no
click was needed.

**Also check**: the past/upcoming distinction survives greyscale (VS-004 — screenshot and desaturate,
or use a browser's colour-blindness simulator).

*(FR-010, FR-011, FR-012, SC-008, VS-004)*

---

## V4 — Choosing an hour changes nothing but the panel

Do all three steps — each catches a different way the page can move.

1. **Ordinary case.** Click an hour tile several tiles away from the chosen one.
   **Expect**: the nine values update instantly, no loading state, **the strip does not move**, the
   page does not scroll, and the tile stays exactly under the pointer. The clicked tile is now
   marked and the previous one is not.

2. **Below the fold.** Narrow the window to 320px so the strip sits below the fold, scroll it into
   view, then click a tile near the strip's right edge.
   **Expect**: no vertical page movement at all.
   *Catches*: `scrollIntoView` used instead of container `scrollLeft` — it walks every scrollable
   ancestor, so the page jumps (research R7).

3. **Bottom of the page, long value.** Scroll to the very bottom, then click between an hour with a
   short condition ("Clear") and one with a long one ("Thunderstorm with heavy hail").
   **Expect**: the page does not shift.
   *Catches*: a panel whose height changes with its content. The document shrinks, the browser
   clamps the scroll position, and the page moves **with no scroll call made** — so it survives a fix
   for step 2. The fix is a `min-height` on the panel (research R7a).

*(FR-009, FR-013, SC-002)*

---

## V5 — The hour carries across days

Choose 16:00 on today. Then select Saturday. Then Sunday.

**Expect**: each day opens **already on 16:00**, with no re-choosing. The panel heading names the new
day and 16:00. Every value belongs to the newly selected day.

Now walk all seven days in turn.

**Expect**: seven day-clicks, zero hour-clicks, and the same clock hour throughout.

*(FR-010, FR-004, SC-009, US2 scenarios 5–6)*

---

## V6 — Keyboard alone

Using only Tab, Shift+Tab and Enter/Space:

1. Tab into the strip. **Expect**: every tile is reachable, focus is clearly visible, and no arrow
   key is needed.
2. Tab to a tile that starts off-screen. **Expect**: the strip scrolls it into view automatically,
   and the **page** does not scroll.
3. Activate a tile. **Expect**: it is chosen and the panel updates.
4. Shift+Tab back to before the strip and Tab once. **Expect**: a "skip" link becomes **visible while
   focused**; activating it moves focus past all tiles onto the hour panel.

*(FR-018, FR-018a, SC-006, US3 scenarios 1–3)*

---

## V7 — Screen reader

With VoiceOver, NVDA, or Orca:

1. Load the page. **Expect**: the hour panel is **not** announced on first render — nothing was
   chosen by the visitor yet.
2. Choose an hour. **Expect**: the change is announced, and the nine values read as labelled
   label/value pairs with units.
3. Move to a tile. **Expect**: the chosen tile is conveyed as current.

*(FR-019, US3 scenario 4)*

---

## V8 — 320 pixels

Set the viewport to 320 × 568.

**Expect**:

- **At least 6 hour tiles visible at once** without scrolling the strip (SC-010).
- Every hour label reads as a full clock time — `16:00`, not `16` (VS-005).
- It is visually apparent that more hours exist beyond the edge (VS-006).
- **The page never scrolls horizontally.** Any sideways movement happens inside the strip alone.

Then sweep 320 → 1920 px and confirm the page never gains a horizontal scrollbar.

*(FR-021, VS-001, VS-005, VS-006, SC-005, SC-010)*

---

## V9 — Reduced motion

Enable the OS "reduce motion" setting, reload, and select a different day.

**Expect**: the strip repositions to the carried hour **instantly**, with no smooth animation.

*(FR-022, US3 scenario 6)*

---

## V10 — Zero is a value, not a gap

Find an hour with no rain — or force it by editing a cached payload in DevTools
(`localStorage` → `tata-weather-forecast-v4`) to set an hour's `precipitation` and
`precipitation_probability` to `0`, and its `wind_speed_10m` to `0`.

**Expect**: `0 mm`, `0%`, `0 km/h` — **not** `–`. Then set the same fields to `null`.

**Expect**: `–` for each, with the row still present and labelled.

**Why this scenario exists**: it is the single most likely bug in the feature, and the boundary is
invisible in normal weather.

*(FR-016)*

---

## V11 — Missing data degrades correctly

In DevTools, edit the cached entry:

1. Delete one day's `hours` array (set it to `[]`).
   **Expect**: that day's **daily table still works**, and only the strip area shows its
   "not available" message. No empty strip, no invented hours.
2. Select a placeholder day with no forecast at all.
   **Expect**: the same clear message, reachable identically by pointer and keyboard.

*(FR-017, US1 edge cases)*

---

## V12 — No extra network requests, ever

Open DevTools → Network, filter to `open-meteo`, then hard-reload.

**Expect**: **exactly one** request. Now select all seven days and a dozen hours.

**Expect**: still exactly one. The counter must not move.

Then reload within 30 minutes.

**Expect**: **zero** requests — served from cache. Confirm the key is
`tata-weather-forecast-v4`; a lingering `-v3` or `-v2` key must be ignored, not served.

*(FR-014, SC-003, data-model §5)*

---

## Deployment check

Only the CSP matters, and only in production — the local dev server enforces none, so this class of
bug **cannot** be caught by V1–V12.

After deploy, open the live site and check the browser console.

**Expect**: the forecast renders and there is **no CSP violation**. A blank forecast plus a
`Refused to connect` error means the request went to a host outside the single permitted origin —
see DC-001. The fix is in the application code, not the CSP.

```bash
curl -sI https://weather.wisebeers.com | grep -i content-security-policy
```

*(DC-001, DC-003)*

---

## Not validated here

- **Wall-clock correctness across a DST transition.** The source supplies a fixed-offset grid, so
  labels can be an hour off for a few days after each change. Accepted, not fixed — DC-005 and
  research R2.
- **23- or 25-hour days.** They do not occur in this source's data. `resolveChosenHour`'s
  nearest-hour fallback is covered by unit test in V1 rather than by a scenario here.
