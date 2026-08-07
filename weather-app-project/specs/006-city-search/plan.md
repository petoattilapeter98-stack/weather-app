# Implementation Plan: City Search

**Branch**: `006-city-search` | **Date**: 2026-08-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-city-search/spec.md`

## Summary

Add a search bar to the masthead. The visitor submits a city name, picks from up to ten matches, and
the whole page — masthead, tab title, current-conditions panel, 7-day bar, daily detail, hourly strip
— becomes that city's weather, in that city's local time. Tata on every load.

The approach stays a strict extension of the static, client-side page: no build step, no dependency,
`public/` still deployable by copy (DC-003). But this is the first feature in the project that is
**not** self-contained in application code, and the first whose central risk is production-only.

Five findings shaped the design more than anything in the spec:

1. **The model pin survives the trip (R1).** This was the blocking unknown: `models=gfs_seamless` was
   chosen for its behaviour at one site (004 R9), and `models=` is request-level, so a model that
   thinned out elsewhere would have emptied the UV rows and the current panel for every city but Tata
   — invisibly to anyone testing from Hungary. Verified at five locations from +10 to −5: 8 daily
   rows, 192 hourly rows, zero `uv_index` nulls, complete current block, everywhere. DC-005 resolves
   in favour of keeping the pin, with no limitation to record.
2. **"Nothing found" is not an empty array (R2).** The provider returns `200` with the `results` key
   **absent**. `json.results.length` throws a `TypeError` on the most ordinary path this feature has,
   and the visitor gets "search could not be completed" where "no place found" belongs — a bug that
   looks exactly like a provider outage.
3. **`timezone=auto` costs almost nothing (R5).** The five existing time call sites were written
   against `utc_offset_seconds`, not against Budapest, so FR-009 — the requirement that reads most
   expensive — needs no logic change in any of them. The trap is elsewhere: `timezone_abbreviation`
   returns `GMT+9`, never `JST`, so FR-008a's stamp label must come from the place name.
4. **The default's coordinates are already the provider's (R6).** Tata's hard-coded
   `47.65289, 18.31838` is byte-identical to what geocoding returns, so FR-015a's coordinate key
   makes the default and a searched Tata the same cache entry rather than two.
5. **A city switch would talk over itself (R10).** `renderDetail` and `renderHourDetail` arm
   `aria-live` after their first render. On a switch those flags are already on, so both regions
   announce at once, on top of FR-019a's focus move — three overlapping announcements for a
   screen-reader user who clicked a day before searching. The flags must be cleared before a
   re-render.

Two spec statements are contradicted by live data and are amended below (R3, R4). Neither changes a
requirement.

The one genuine design problem is **DC-001**: the deployed CSP permits a single host, the geocoding
service is on a second, and `npm run serve` sends no CSP at all. The implementation would pass every
local check and fail for every visitor. This is handled by sequencing — the CSP allowance ships
first, alone, before any application code exists that needs it — rather than by remembering.

## Technical Context

**Language/Version**: JavaScript (ES2022), native ES modules, no transpilation

**Primary Dependencies**: None. Zero runtime dependencies, zero build step — unchanged from 001–005.

**Storage**: `localStorage`, **one key holding a map of up to 8 places**, TTL 30 min unchanged.
Schema version 6 → 7 (data-model §5).

**Testing**: `node --test` over `tests/*.test.js`; pure modules only, no jsdom

**Target Platform**: Modern evergreen browsers, phone through desktop (320px–1920px)

**Deployment**: `public/` mirrored to S3, served via CloudFront, deployed by GitHub Actions on push to
`main`. **Infrastructure change required — see DC-001 and Constitution Check.** First feature in the
project for which this is true.

**Performance Goals**: One weather request per place shown; zero requests for a session that never
searches (SC-010). Search issued on explicit submit only (FR-003, SC-003).

**Constraints**: No server runtime; no framework; `textContent` only, never `innerHTML`; 10 s timeout
shared with the forecast request (FR-011a); focus target programmatically focusable only, never a tab
stop (FR-019a); no new tab stops beyond the search input, its submit control, and the match list.

**Scale/Scope**: 2 new modules, 6 modules touched, 1 Terraform line, 1 static form in `index.html`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Verdict | Basis |
|---|---|---|
| **I. Minimal Viable First** | **PASS** | Smallest slice that delivers the request. No persistence, no history, no favourites, no URL state — all explicitly out of scope, all cheap to add later. Each of the three user stories is independently shippable. |
| **II. Static-Site, Client-Side** | **PASS** | Searches go from the visitor's browser to the provider. No server, no proxy, no build step. `public/` remains deployable by copy (DC-003). |
| **III. Application and Infrastructure Are Separately Tracked** | **PASS** (with call-out) | The feature cannot work in production without a one-line change to `infra/cdn.tf`. §III requires such a change to be named explicitly in the plan and shipped as its own commit under the infra conventions — both of which the Sequencing section and task T004 do. No IaC template, cloud SDK or deployment script enters `public/`; the application stays runnable and testable with no cloud account. Recorded in Complexity Tracking as the project's first instance. |
| **IV. Cost-Conscious by Design** | **PASS** | Still one weather request per place shown; a session that never searches makes exactly the requests it made before (SC-010). Search-as-you-type was rejected in the spec on precisely this ground. Geocoding is free and key-less, and its traffic never touches the CDN or bucket (DC-004). No retry on failure (R9). |
| **V. Simplicity Over Abstraction** | **PASS** | No framework, no state library, no router. One monotonic counter for request ordering rather than `AbortController` (data-model §6); a real `<form>` rather than hand-written key handling (R8); `timezone=auto` rather than a timezone table; no `Intl` re-derivation of a label the response already carries (R5). |

**Post-Phase-1 re-check**: unchanged. Design added no dependency, no build step, and no request beyond
one search per submission and one forecast per place. The infrastructure change below is the same one,
neither widened nor reduced.

**Constitution version**: this plan was checked against **1.1.0**. Principle III was amended on
2026-08-07, prompted by this feature's analysis: it had declared infra out of scope "until infra work
is deliberately brought in as its own tracked effort", a condition met when `infra/` moved in-repo but
never reflected in the text. The anti-coupling rule is unchanged; what changed is that a named,
separately-shipped infra change is now recognised as compliant rather than as a violation.

## Spec Amendments

Two spec statements are contradicted by the live provider. Both are narrative or illustrative; no
requirement, success criterion or scope boundary changes.

1. **Edge Cases, "Non-ASCII and accented names"** — the examples "Zürich" and "Kraków" are wrong.
   The provider returns `Zurich` and `Krakow`: `name` is an English exonym, not the local spelling.
   Queries *with* diacritics do find the place, and `admin2` keeps them (`Kraków`) in the same record
   whose `name` does not. The requirement stands — the page displays what the provider returns and
   transliterates nothing itself — but the examples would have sent an implementer hunting an
   encoding bug that does not exist (R3).
2. **User Story 2** — "Searching 'Tata' finds four settlements" and its Independent Test "confirm
   four distinguishable results". The provider returns **21** places named exactly "Tata"; ten will be
   shown, which is FR-007 working correctly. The test as written fails against correct behaviour. The
   four the spec names are the top four by rank and do appear first. This strengthens the spec's own
   case for never auto-selecting (R4).

## Project Structure

### Documentation (this feature)

```text
specs/006-city-search/
├── plan.md              # This file
├── research.md          # Phase 0 — R1..R10
├── data-model.md        # Phase 1 — Place, SearchResultSet, cache, page identity
├── quickstart.md        # Phase 1 — validation guide
├── contracts/
│   └── open-meteo-geocoding.md
├── checklists/
│   └── requirements.md  # written by /speckit-specify
└── tasks.md             # NOT created by /speckit-plan
```

### Source Code (repository root)

```text
weather-app-project/
├── public/
│   ├── index.html            # M  search form in masthead; identity elements get ids
│   ├── scripts/
│   │   ├── geocode.js        # +  search request + normalisation (pure core, thin wrapper)
│   │   ├── place.js          # +  DEFAULT_PLACE, place key, display labels
│   │   ├── weather-api.js    # M  forecastUrl(place); timezone=auto; ForecastSet.place
│   │   ├── cache.js          # M  per-place map, cap 8, v6 -> v7
│   │   ├── render.js         # M  renderResults, renderSearchStatus, identity, live-flag reset
│   │   ├── main.js           # M  submit + choose handlers, search token, focus move
│   │   ├── current.js        # ·  unchanged
│   │   ├── format.js         # ·  unchanged
│   │   ├── hours.js          # ·  unchanged
│   │   ├── selection.js      # ·  unchanged
│   │   └── weather-codes.js  # ·  unchanged
│   └── styles/
│       ├── layout.css        # M  search bar + match list, 320px-1920px
│       └── theme.css         # M  search bar + status message styling
└── tests/
    ├── geocode.test.js       # +  normalisation, absent `results`, malformed records
    ├── place.test.js         # +  key precision, labels, default
    ├── cache.test.js         # M  per-place isolation, cap/eviction, v6 discard
    └── weather-api.test.js   # M  URL construction, place on the set

infra/
└── cdn.tf                    # M  connect-src gains the geocoding host  ← ships FIRST, alone
```

**Structure Decision**: The existing flat `public/scripts/` layout is kept — nine modules, no
directories, each with one job. Two are added rather than folding search into `weather-api.js`:
`geocode.js` calls a different host with a different contract and a different failure vocabulary, and
`place.js` holds the identity and label rules that `weather-api.js`, `cache.js` and `render.js` all
need, so putting them in any one of those would make the other two depend on it.

`current.js`, `format.js`, `hours.js`, `selection.js` and `weather-codes.js` are untouched — the
concrete form of FR-022, and of R5's finding that the time modules were already written against the
offset rather than against Hungary.

## Sequencing

The order is the mitigation for DC-002, and it is not negotiable.

**Step 1 — `infra/cdn.tf`, alone, merged and applied before any application code.** Adding a host to
`connect-src` is backward compatible: nothing currently deployed calls it, and no existing behaviour
depends on its absence. So it can ship on its own, verified against the live site by confirming the
response header carries the new host. Done first, the trap is *removed* rather than managed — there
is no window in which the application code exists and the policy does not.

Handled per the project's Terraform convention (plan-and-review, then apply), with the decision
recorded in `infra/README.md`; `infra/CLAUDE.md:50` pins the existing allowance as a must-keep
invariant, so this is an addition to that line, never a rewrite of it.

**Step 2 — application code**, whose PR then touches `public/` only, which is what the deploy
workflow watches.

This is also exactly the shape Constitution III requires of a feature-driven infra change: one commit,
one line, one reviewable unit, in the repo's own infra area under its own conventions, rather than
smuggled into a feature PR.

## Complexity Tracking

> Recorded as the project's first feature-driven infrastructure change. Under Constitution 1.1.0 this
> is a compliant call-out rather than a violation (§III), but it is logged in full because it is the
> precedent later features will be read against.

| Change | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| **`infra/cdn.tf`** — `connect-src` gains `https://geocoding-api.open-meteo.com` | The deployed CSP permits exactly one host. The provider's place-search service is on a second one. Verified 2026-08-07: there is no equivalent endpoint on the permitted host — `api.open-meteo.com/v1/search` returns 404 — so no application-code workaround exists. Without it the feature is broken for every visitor, silently (DC-002). | **Proxying the search through the existing host** — impossible without a server, which Constitution II forbids outright. **A second provider on the permitted origin** — none exists; introducing a paid or key-bearing one is barred by Constitution IV and by the spec's Assumptions. **Shipping without it** — the failure is production-only and silent; this is DC-002, the sharpest trap in the codebase. **Loosening the CSP generally** (`connect-src *`) — strictly worse than naming one host. |

The change is narrow and bounded: one directive, one added host, named in the plan as the
constitution's Development Workflow requires ("call out … so it can be weighed") — which is what this
row and the Sequencing section do. Nothing here couples application code to infrastructure: no IaC
template, no cloud SDK, no deployment script enters `public/`, and the application remains runnable
and testable with no AWS account. The coupling is a deployment prerequisite, not a code dependency —
the distinction §III now draws explicitly.

**No other infrastructure change is expected.** The spec is explicit that if planning concluded
otherwise, that would signal the approach had drifted. It did not: the bucket, the distribution, the
domain and the deploy workflow all need nothing.
