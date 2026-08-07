# Quickstart: Validating City Search

**Feature**: 006-city-search | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

How to prove this feature works. Entities are in [data-model.md](./data-model.md), the provider
contract in [contracts/open-meteo-geocoding.md](./contracts/open-meteo-geocoding.md).

## Prerequisites

```bash
cd weather-app-project
node --version          # >= 20, for node:test
npm test                # baseline: everything green before you start
npm run serve           # http://localhost:8000
```

No install step, no build, no API key.

> **`npm run serve` sends no Content-Security-Policy.** Every check below passes locally whether or
> not the DC-001 infrastructure change has shipped. Local success is not evidence that search works
> in production. §7 is the only check that tests this, and it can only run against the live site.

---

## 1. Unit tests

```bash
npm test
```

Covers the pure cores; no network, no DOM.

| Area | Must cover |
|---|---|
| `geocode.js` | **Absent `results` key → `status: 'empty'`, not a throw** (R2 — the one that bites) · empty `results` → same · records missing `name`/`country`/`latitude`/`longitude` dropped individually, list still returned · malformed JSON → `'failed'` · `admin1` null → region omitted, record kept |
| `place.js` | Key is `"lat,lon"` at full precision · `DEFAULT_PLACE` key equals the key derived from a searched Hungarian Tata (R6) · labels omit region when null |
| `cache.js` | Two places stored, neither returns the other's set (SC-009) · **a miss for place A never falls back to place B, on the stale path too** · 9th place evicts the oldest · a v6 entry is discarded (FR-016) |
| `weather-api.js` | URL carries the given coordinates and `timezone=auto` · `models=gfs_seamless`, `forecast_days=7`, `past_days=1` and all field lists unchanged · `ForecastSet.place` is the requested place |

## 2. Default on load (FR-002, SC-005)

Open `http://localhost:8000`. Tata, Hungary, exactly as before this feature.

DevTools → Network, filter `geocoding`: **zero requests** (FR-017, SC-003). Reload: still zero, still
Tata. Search for another city, then reload — Tata again (FR-002, US1 §5).

## 3. Search, disambiguate, switch (US1, US2)

| Do | Expect |
|---|---|
| Submit `Tata` | **Ten** matches, each with country and region where present. Hungary, Morocco, Uganda, Papua New Guinea first (FR-006, FR-007 — and note R4: not four) |
| Pick Hungary | Page stays on Tata. Network: **no new forecast request** — same coordinates, same cache key (R6) |
| Submit `Vienna`, pick Austria | Tab title, masthead, location line, panel heading and observation stamp all say Vienna. Bar, detail and strip reload (FR-008, FR-008a, SC-011) |
| Submit `asdfghjkl` | "No place found". **Vienna's weather still on screen, unchanged** (FR-010, SC-006) |
| Submit `a` | Nothing requested; a message saying what is needed (FR-004) |
| Submit whitespace only | Nothing requested, nothing changes (US2 §5) |
| Submit `München` | Both `Munich` and `München` listed as separate places — correct, not a duplicate (R3) |

**Request count (SC-010)**: with the Network panel filtered to `open-meteo`, viewing one city costs
exactly one forecast request. Clicking days and hours after a switch costs zero.

**Timing (SC-001)**: run the Vienna row from a cold load with a stopwatch. Page load → Vienna's
current conditions readable must be under 15 seconds, in exactly three interactions (type, submit,
choose). If it exceeds either, the cause is almost certainly a request made serially that the design
intends to be single — check the request count above before looking at rendering.

**Behaviour after a switch (FR-022)**: on the searched city, select a day and an hour. The bar, daily
detail and hourly strip must behave exactly as they do on Tata — same panels, same current-hour
highlighting, same reveal-and-scroll. This is the half of FR-022 the Tata regression gate cannot
reach.

## 4. Every time is the chosen city's (FR-009, SC-004)

The requirement most likely to pass locally and be wrong in production — a tester in Hungary cannot
see this fail for European cities.

1. Search `Tokyo`, pick Japan.
2. Compare the observation stamp against the real current time in Tokyo. It must match Tokyo, not
   your clock and not Budapest.
3. The current-hour highlight in the hourly strip must sit on Tokyo's hour.
4. Sunrise and sunset must be plausible for Tokyo.
5. Repeat with `Lima` (−5) and `Reykjavik` (0) — one either side of UTC.
6. The stamp reads "…, Tokyo local time" — **never "GMT+9"** (R5).

To be certain the visitor's own zone is not leaking in, re-run one city under a different clock:

```bash
TZ=Australia/Sydney npm run serve    # displayed times must not move
```

## 5. Keyboard and screen reader (US3, FR-018, FR-019, FR-019a)

**Keyboard only**, no pointer at any point:

1. Tab to the search field. Type `Vienna`. Press Enter — the form submits (R8).
2. Tab through the matches; each is reachable and activatable.
3. Choose one. **Focus lands on the updated weather content, which names the city.** Not the page
   body, not a removed element (FR-019a).
4. Tab onward: the focus target is not itself a tab stop, and the day buttons follow in order — 004's
   FR-017 still holds.

**Screen reader** (VoiceOver, NVDA or Orca):

- The search field is announced as a city search (FR-018).
- Each match is announced with its country.
- Every outcome is announced: match count, "no place found", failure (SC-008).
- **The R10 check — do this in exactly this order**: load the page, *click a day* in the bar, *then*
  search and pick a city. The day and hour panels have armed their `aria-live` by then, so a missed
  flag reset makes all three announcements fire at once. One announcement is correct; three is the
  bug.

## 6. Narrow screens (FR-020, VS-004, SC-007)

DevTools responsive mode at **320**, 375, 768, 1280, 1920:

- No horizontal scrolling of the page at any width.
- Search field and submit control usable at 320 px.
- A long name with a long country — search `Bandar Seri Begawan` — **wraps rather than truncating the
  country**, which is what distinguishes the match (VS-004).
- In-progress, "nothing found" and failure states are each distinguishable without colour (VS-002,
  VS-003) — check in greyscale.

## 7. Production — the DC-001 check ⚠

**Nothing above tests this.** The local server sends no CSP, so search works locally whether or not
the policy allows the geocoding host.

**Before the application code deploys**, confirm the allowance is live:

```bash
curl -sI https://weather.wisebeers.com/ | grep -i content-security-policy
```

The `connect-src` directive must list **both** `https://api.open-meteo.com` and
`https://geocoding-api.open-meteo.com`. If it names only the first, search will fail for every
visitor, with nothing in the page to indicate why.

After deploying, on the live site: search a city, and check the browser console. A CSP violation
names the blocked directive explicitly. Zero violations, and the forecast still loads, is the pass
condition.

## 8. Failure paths (FR-011, FR-011a, FR-012)

| Simulate | Expect |
|---|---|
| DevTools → Offline, submit a search | "Search could not be completed"; weather on screen unchanged (FR-011, SC-006) |
| Throttle to a stalled profile | Abandoned at 10 s and reported; the in-progress indicator never outlives it (FR-011a, FR-013) |
| Offline, then pick a match | Names the city that failed; search bar still usable, no reload needed (FR-012) |
| Submit two searches quickly | Only the second's result is applied — the first never overwrites it, even arriving late (FR-014) |
| Same, but pick a match then immediately search again | Same guarantee on the *forecast* request, which is the slower one (data-model §6) |

## Done when

- [ ] `npm test` green, including the absent-`results` case (R2)
- [ ] Tata on every load; zero geocoding requests until a submit (SC-003, SC-005)
- [ ] Load → another city's conditions in under 15 s and 3 interactions (SC-001)
- [ ] Day and hour selection behave identically on a searched city as on Tata (FR-022)
- [ ] All six identity surfaces name the chosen city (SC-011)
- [ ] Times correct for Tokyo, Lima and Reykjavík, and unmoved under a changed `TZ` (SC-004)
- [ ] Keyboard path complete; focus lands on the weather content and is not a tab stop (FR-019a)
- [ ] One announcement on a city switch, not three (R10)
- [ ] No horizontal scroll, 320–1920 px (SC-007)
- [ ] **Live `connect-src` names the geocoding host, verified before the code deploys (DC-001)**
- [ ] One forecast request per city; a no-search session unchanged (SC-010)
