# Phase 0 Research: City Search

**Feature**: 006-city-search | **Date**: 2026-08-07 | **Spec**: [spec.md](./spec.md)

Every finding below was verified against the live provider on 2026-08-07, not inferred from
documentation. Three of them contradict something the spec asserts; those are called out as
**spec amendment** and carried into [plan.md](./plan.md).

---

## R1 — DC-005: does the pinned model work away from Hungary? **(blocking unknown — resolved)**

**Decision**: Keep `models=gfs_seamless`. No limitation to record.

This was the one finding that could have forced a redesign. `models=` is a request-level parameter,
so it governs the daily, hourly *and* current blocks at whatever coordinates are asked for — and the
pin was chosen for its behaviour at **one** site (004 R9). A model that returned nulls elsewhere
would have emptied the UV rows and the current panel for every city but Tata, and no test run from
Hungary would have shown it.

Verified at five locations spanning every populated latitude band and both hemispheres, each with
the full production parameter set (`daily`, `hourly`, `current`, `past_days=1`, `forecast_days=7`):

| Location | Timezone | Daily rows | Hourly rows | `uv_index` nulls | Current block |
|---|---|---|---|---|---|
| Tokyo | Asia/Tokyo (+9) | 8 | 192 | 0 | complete |
| Sydney | Australia/Sydney (+10) | 8 | 192 | 0 | complete |
| Nairobi | Africa/Nairobi (+3) | 8 | 192 | 0 | complete |
| Lima | America/Lima (−5) | 8 | 192 | 0 | complete |
| Reykjavík | Atlantic/Reykjavik (0) | 8 | 192 | 0 | complete |

8 daily rows and 192 hourly rows are exactly what `forecast_days=7 + past_days=1` should produce, so
the window arithmetic in `startOfWindow` and `hoursByDate` needs no change. Zero `uv_index` nulls is
the specific thing that disqualified `icon_seamless` and `ecmwf_ifs025` in 004 R9; `gfs_seamless`
holds its advantage globally.

**Alternatives considered**: Dropping the pin for `best_match` — rejected, it reintroduces the
+2.9 °C overnight bias 004 R9 measured. Per-location model selection — rejected outright: it is a
second request or a lookup table, and it is exactly the "issue extra requests to compensate" that
DC-005 puts out of bounds.

---

## R2 — The geocoding contract, and the shape of "nothing found"

**Decision**: `GET https://geocoding-api.open-meteo.com/v1/search?name=…&count=10&language=en&format=json`.
Full contract in [contracts/open-meteo-geocoding.md](./contracts/open-meteo-geocoding.md).

**The finding that matters**: on no match the provider returns **HTTP 200 with the `results` key
absent entirely** — the body is `{"generationtime_ms":0.19}`. It does not return an empty array, and
it does not return an error.

```
GET /v1/search?name=asdfghjkl&count=10  ->  200  {"generationtime_ms":0.19025803}
```

This is the single most likely place for this feature to acquire a bug. Code written to the obvious
mental model — `json.results.length === 0` — throws a `TypeError` on the *most ordinary* failure
path there is, and FR-010's "no place was found" message would be replaced by FR-011's "search could
not be completed". Both paths are visible, so the defect would look like a provider outage rather
than a bug in the page. Normalisation MUST treat a missing `results` and an empty `results` as the
same thing: zero matches, a success.

A single record carries far more than the feature needs (`elevation`, `postcodes` — Zürich alone
returns 35 — `admin1_id`, `admin2_id`, `admin3_id`, `country_id`, `feature_code`, `population`).
Normalisation keeps six fields and discards the rest, matching how `normalizeForecast` already
treats the forecast payload.

---

## R3 — Place names are anglicised, not returned as written **(spec amendment)**

**Decision**: Keep `language=en`. Amend the spec's edge case, which is factually wrong.

The spec's Edge Cases say:

> **Non-ASCII and accented names**: Searchable and displayable as the provider returns them (e.g.
> "Zürich", "Kraków"). Names are never transliterated or stripped.

Both worked examples are wrong. Verified:

| Query | Returned `name` | Returned `admin1` / `admin2` |
|---|---|---|
| `Zürich` | `Zurich` | `Canton of Zurich` |
| `Kraków` | `Krakow` | `Lesser Poland` / `Kraków` |
| `München` | `Munich` **and** `München` (two separate records) | `Bavaria` |

Three separate facts, all counterintuitive:

1. **The query side is fine.** Searching "Zürich" or "Kraków" with diacritics finds the place. The
   spec's "searchable" half holds.
2. **The `name` field is an English exonym**, not the local name. Diacritics are stripped because
   the English name genuinely has none, not because a filter ran.
3. **`admin2` keeps its diacritics** (`Kraków`) while `name` does not, in the *same record*. So the
   page will legitimately display a match reading "Krakow — Lesser Poland, Poland" alongside a
   region name that spells it differently. That is the provider's data, not a rendering bug, and it
   should not be "fixed".

The requirement itself survives: the page still displays exactly what the provider returns and still
never transliterates anything itself. Only the illustrative examples were false, and they were false
in a way that would have sent an implementer hunting for an encoding bug that does not exist. The
`München` row is the sharpest one — the provider returns *both* spellings as distinct places, which
is also a live instance of the "two matches identical in name and country" edge case.

**Alternatives considered**: Dropping `language=en` — rejected, it changes nothing (`Kraków` still
returns `Krakow`) and forfeits the guarantee that country names arrive in the page's stated language
(FR-021). `language=` set to the chosen city's language — rejected, out of scope by name
("Multi-language support, including localising place names").

---

## R4 — "Tata" matches 21 places, not 4 **(spec amendment)**

**Decision**: No requirement changes. Amend User Story 2's narrative and its Independent Test.

The spec says "Searching 'Tata' finds four settlements — in Hungary, Morocco, Uganda and Papua New
Guinea", and User Story 2's Independent Test is "Search 'Tata' and confirm four distinguishable
results". Requesting `count=100` returns **21 records whose name is exactly `Tata`**, across:

> Hungary, Morocco, Uganda, Papua New Guinea, Senegal, Ivory Coast, Nigeria, Mauritania, Benin,
> Sierra Leone (×2), Cameroon, Timor-Leste, Ghana, China, Nepal (×6)

This changes no requirement — FR-007 already caps the list at 10, and the four the spec names are
the top four by the provider's ranking, so they do appear first. But an Independent Test that says
"confirm four results" **fails against correct behaviour**, because ten will be shown. Left as
written, it would be read either as a bug in the cap or as a reason to filter the list.

It also strengthens the spec's own argument. The Decisions section justifies never auto-selecting on
the grounds that "Tata" is ambiguous; it is five times more ambiguous than the spec claims. Nepal
alone returns six.

---

## R5 — Timezone: `timezone=auto`, and the abbreviation is not usable as a label

**Decision**: Replace the hard-coded `&timezone=Europe%2FBudapest` with `&timezone=auto`. Build the
observation-stamp label from the **place name**, never from `timezone_abbreviation`.

`timezone=auto` resolves the zone from the requested coordinates and returns both `timezone`
(`Asia/Tokyo`) and `utc_offset_seconds` (`32400`). That is precisely the contract every existing
time path in the page already depends on: `clockOrNull`, `hoursByDate` and `format.clockLabel` slice
provider stamps rather than parsing them *because* the provider pre-shifted them, and
`observationAgeMs` and `currentHourLabel` reconstruct "now" from `utc_offset_seconds`. Those five
call sites need **no logic change** — they were written against the offset, not against Budapest.
This is why FR-009 is far cheaper than it looks.

**The trap**: `timezone_abbreviation` is the obvious source for FR-008a's "timezone label on the
observation stamp", and it is unusable. Live values are `GMT+9`, `GMT+10`, `GMT+3`, `GMT-5`, `GMT` —
not `JST`, `AEST`, `EAT`. The current label reads `Observed at 14:30, Tata local time`
(`render.js:382`); the mechanical substitution produces `Observed at 21:15, GMT+9 local time`, which
is worse than what it replaced and reads as a bug. FR-008a is satisfied by the place name —
`Observed at 21:15, Tokyo local time` — which is what a visitor would say aloud and which cannot
disagree with the heading directly above it.

**Alternatives considered**: Deriving an abbreviation from the IANA zone via `Intl.DateTimeFormat`
with `timeZoneName: 'short'` — rejected under Constitution V. It re-derives, in the visitor's
browser, a label the page already has a better source for, and its output varies by browser locale.

---

## R6 — The default place's coordinates are already the provider's

**Decision**: Express Tata as an ordinary `Place` record. It gets no special case.

`FORECAST_URL` hard-codes `latitude=47.65289&longitude=18.31838` (`weather-api.js:15-16`). The
geocoding service returns, for the Hungarian Tata, `latitude: 47.65289, longitude: 18.31838` —
identical to the full precision already shipped.

This is what makes FR-015a work rather than merely sound reasonable. The clarification chose
coordinates as identity partly because "the hard-coded default Tata already has them while carrying
no provider identifier"; the stronger fact is that the default's coordinates are **byte-identical**
to what a search for Tata yields. A visitor who searches "Tata", picks Hungary, and lands on the
place they were already looking at will compute the same cache key and hit the same saved copy. Had
the two differed in the last decimal, that path would have silently duplicated the record — the kind
of defect that never surfaces as an error, only as a wasted request.

The default `Place` is therefore a literal in the source, not a lookup: no search is issued on load
(FR-017, SC-010), and a session that never searches makes exactly the requests it made before.

---

## R7 — Keeping saved copies separate: one key holding a bounded map

**Decision**: One `localStorage` key, `tata-weather-forecast-v7`, holding a map of place key →
entry, capped at 8 places with oldest-write eviction. Place key is `"<lat>,<lon>"` at the precision
sent (R6). Details in [data-model.md](./data-model.md) §5.

The spec constrains this from both sides. FR-015 forbids showing one place's data for another, and
the Assumptions require that "switching between two cities within that window serves both from saved
copies" — so a single-record cache that overwrites on every switch is ruled out, even though it is
the smallest change to `cache.js`.

**Alternatives considered**:

- *One `localStorage` key per place* (`…-v7:47.65289,18.31838`) — rejected. It is marginally simpler
  to read and write, but nothing ever deletes the keys. Every city a visitor looks at leaves a
  permanent ~13 KB record, and a version bump orphans all of them rather than replacing them, since
  the discard-by-version mechanism in `readEntry` only works on a key it actually reads. Unbounded
  growth in a store with a ~5 MB quota, cleaned up by nobody.
- *A cap with no eviction* (refuse to write once full) — rejected. It makes the cache progressively
  useless in exactly the session that uses the feature most.
- *8 places* — a number, not a principle. Two or three is the realistic working set; eight leaves
  room without approaching the quota (~104 KB worst case against ~5 MB).

The cap is what turns "keep copies separate" into something with a bound. Eviction by oldest write
rather than true LRU because `writeCache` already has the write timestamp in hand and read-time
bookkeeping would mean writing to storage on every read.

---

## R8 — `form-action 'none'` and the search form

**Decision**: Use a real `<form>` with `preventDefault()` on submit. The deployed CSP is a safety
net here, not an obstacle.

`infra/cdn.tf:31` sets `form-action 'none'`. That directive governs where a form may *navigate*, so
a form whose submit handler calls `preventDefault()` never engages it. The reason to prefer a real
form over a bare input plus a click handler is FR-019: a form gives Enter-to-submit, the mobile
keyboard's "Go" key, and the implicit-submission behaviour keyboard users expect, with no key
handling written by hand (Constitution V).

The useful consequence: if the module fails to load or throws before binding, the form cannot
silently navigate to `/?city=…` and lose the page — the CSP blocks it. A failure stays a visible
non-event rather than a mystery reload. Worth stating because the natural instinct on reading
`form-action 'none'` is to avoid a form; the opposite is correct.

---

## R9 — Rate limiting arrives as a 200 with an unparseable body

**Decision**: No new handling. The existing `fetchForecast` failure ladder already covers it; reuse
its exact shape for the search request.

While probing, several rapid consecutive requests returned **HTTP 200 with a zero-byte body**.
Re-run after a short pause, the identical URLs returned full results. The provider's free tier sheds
load without an error status and without a JSON error object.

`fetchForecast` survives this by accident of good structure: `response.ok` passes, then
`await response.json()` throws on the empty body, and the `try/catch` around it converts that into a
`ForecastError` (`weather-api.js:573-578`). The search path MUST keep the same three-layer ladder —
network/timeout, `!response.ok`, then parse — rather than the two most implementations write. The
spec's edge case ("The provider refuses the search because a rate limit was hit → reported as a
search that could not be completed") is satisfied by this and needs nothing specific to rate limits.

This also retires one temptation: retrying. A retry on an empty 200 doubles the request volume
against a provider that just said it was shedding load, and FR-011 already has a correct visible
outcome.

---

## R10 — Focus and live regions on a city switch

**Decision**: Focus target is `#forecast-root`'s current-conditions region with `tabIndex = -1`.
**Reset the deferred-`aria-live` flags on every city switch.**

FR-019a needs a programmatically-focusable, non-tab-stop target. The pattern is already in the
codebase: `hourDetail.tabIndex = -1` as a skip-link destination that never enters the tab order
(`render.js:253-255`). Reusing it keeps 004's FR-017 intact, exactly as the spec's clarification
requires.

**The non-obvious hazard.** `renderDetail` and `renderHourDetail` switch `aria-live="polite"` on only
*after* their region first holds content, guarded by a `dataset.live` flag, so the initial render
with no visitor input is not read aloud (`render.js:457-465`, `647-650`). A city switch re-renders
the whole root — and because those flags are already `'on'` from the visitor's earlier interactions,
**both live regions would announce their new contents at once**, on top of the focus move and its
own announcement. A screen-reader user picks a city and receives three overlapping announcements,
one of which is a full detail table they did not ask for.

The city switch is the same situation as first load — content appearing with no interaction inside
that region — so it must be treated the same way: clear `dataset.live` and remove the `aria-live`
attributes before re-rendering, letting the focus move be the single announcement (FR-019a, FR-018).
The flags then re-arm on the visitor's next day or hour click, restoring FR-014 behaviour for the new
city.

This is invisible to every test that does not involve a screen reader, and invisible to a screen
reader unless the visitor clicks a day *before* searching. It is the accessibility twin of the
timezone trap in DC-002.
