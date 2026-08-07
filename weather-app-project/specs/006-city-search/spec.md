# Feature Specification: City Search

**Feature Branch**: `006-city-search`

**Created**: 2026-08-07

**Status**: Draft

**Input**: User description: "I would like to extend the application with the option to be able to search for other cities than Tata. Tata would be the default, but there would be a search bar to look for others."

## Decisions

Four questions were open at specification time. Each was resolved by decision rather than by asking.

- **Q: Does a chosen city survive a reload?** → **No.** Every load starts on Tata. This matches the
  page's established discipline — the selected day and the chosen hour are deliberately not persisted
  either — and it makes "Tata is the default" mean the same thing on every visit rather than only the
  first. It is the smallest slice that delivers the request (Constitution I) and is cheap to reopen
  later if the habit proves annoying.
- **Q: Search as you type, or on submit?** → **On submit only.** Search-as-you-type multiplies requests
  to a provider by roughly one per keystroke. That is the one recurring cost surface this architecture
  cannot eliminate (Constitution IV), and spending it on prefixes nobody meant to search is the
  clearest possible waste.
- **Q: How is an ambiguous name resolved?** → **By showing the matches and letting the visitor pick.**
  "Tata" alone matches 21 settlements across four continents, so guessing the first result would
  confidently show Moroccan weather to someone who meant Hungary. The page never auto-selects.
- **Q: Does the rest of the page follow the chosen city?** → **Entirely.** A city is not a label change.
  Every time on the page — the current observation stamp, the day names, the hourly tiles, the current-hour
  highlight, sunrise and sunset — is stated in the *selected city's* local time, not Tata's and not the
  visitor's. Showing Tokyo's forecast against Budapest's clock is a defect that is invisible to anyone
  testing from Hungary.

## Clarifications

### Session 2026-08-07

- Q: When the visitor switches to another city, which parts of the page's identity change to name that
  city? → A: **All of them.** The browser tab title, the page description, the main heading, the location
  line, the current-conditions panel heading and the observation stamp's timezone label all name the
  chosen place. A tab reading "Tata Weather" while showing Vienna is wrong, and the tab title is how a
  visitor with many tabs open finds this one again. The site has no branding to lose by renaming itself.
- Q: After the visitor picks a city from the match list, where does keyboard focus go and what happens to
  the list? → A: **The list clears and focus moves to the updated weather content**, which announces the
  newly shown city. The visitor's task is finished at the moment they pick, and what they want next is to
  read the weather. Without this, the list vanishes and focus falls to the page body, stranding keyboard
  and screen-reader users at the top of the document with no signal that anything changed — a search that
  passes a mouse test and fails everyone else. The focus target is programmatically focusable only, not a
  tab stop, so 004's FR-017 continues to hold.
- Q: How long should a city search wait before giving up? → A: **The same 10 seconds the forecast request
  already uses.** Constitution V prefers the plainest solution, and a second timeout constant would need
  its own justification. Failing tighter only risks false failures on connections that were going to
  succeed, and a false failure is worse for the visitor than a slow success.
- Q: What identifies a place, for keeping each one's saved forecast separate? → A: **Its coordinates, at
  the precision the forecast request sends them.** They are exactly what the forecast request is
  parameterised by, so a key built from them cannot disagree with the data it labels, and the hard-coded
  default Tata already has them while carrying no provider identifier. Name-plus-country was rejected
  because the spec's own edge case shows it is not unique; a provider identifier was rejected because it
  introduces a second identity space that the default city sits outside of.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Look up another city (Priority: P1)

A visitor wants the weather somewhere other than Tata. They type a city name into a search bar at the
top of the page, submit it, pick their city from the matches, and the whole page — current conditions,
7-day bar, daily detail, hourly strip — becomes that city's weather.

**Why this priority**: This is the feature. It stands alone: with nothing else built, the page has
gained the ability to answer the question for anywhere in the world.

**Independent Test**: Search for "Vienna", pick the Austrian result, and confirm every part of the page
now describes Vienna.

**Acceptance Scenarios**:

1. **Given** the page has loaded, **When** the visitor looks at it, **Then** a search bar is visible
   above the weather content, and the page is showing Tata.
2. **Given** the visitor types a city name and submits, **When** matches are found, **Then** they are
   shown a list of matching places, each identified well enough to tell them apart.
3. **Given** a list of matches, **When** the visitor picks one, **Then** the current-conditions panel,
   the 7-day bar, the daily detail and the hourly strip all reload for that place, and the page names
   the place they picked.
4. **Given** a city is being shown, **When** the visitor reads any time on the page, **Then** it is
   that city's local time.
5. **Given** the visitor reloads the page, **When** it finishes loading, **Then** it is showing Tata
   again.

---

### User Story 2 - Tell matches apart, and know when there are none (Priority: P2)

Searching "Tata" finds 21 settlements — Hungary, Morocco, Uganda and Papua New Guinea rank first, and
Nepal alone holds six. The visitor must be able to see which is which. Searching "asdfgh" finds
nothing, and the visitor must be told so plainly rather than left watching an empty box.

**Why this priority**: Without it P1 is a coin flip on any ambiguous name, which is most short names.
It needs P1 to exist before there are results to disambiguate.

**Independent Test**: Search "Tata" and confirm ten distinguishable results — the FR-007 cap applied
to a much longer list — with Hungary among the first four; search a nonsense string and confirm an
explicit "nothing found" message.

**Acceptance Scenarios**:

1. **Given** several places share the searched name, **When** the matches are shown, **Then** each
   carries its country and, where the provider supplies one, its region — never a bare name repeated.
2. **Given** no place matches, **When** the search completes, **Then** the visitor is told no place was
   found, and the weather currently on the page is left exactly as it was.
3. **Given** a search is submitted, **When** the provider cannot be reached or fails, **Then** the
   visitor is told the search could not be completed, and the weather currently on the page is left
   exactly as it was.
4. **Given** a chosen city's forecast cannot be retrieved, **When** the failure is shown, **Then** the
   visitor is told which city failed and can search again without reloading the page.
5. **Given** the visitor submits an empty search, **When** they do, **Then** nothing is requested and
   nothing on the page changes.

---

### User Story 3 - Search from any device, by any means (Priority: P3)

A visitor on a 320-pixel phone, on a keyboard, or with a screen reader can complete the same search
and reach the same result.

**Why this priority**: The page's existing accessibility and narrow-screen behaviour are established
and must not regress. This is the first genuinely interactive control the page has ever carried, so
it is also the first that can break either.

**Independent Test**: At 320 pixels, complete a search with the keyboard alone; with a screen reader,
confirm the search bar, the results and the outcome of a search are all announced.

**Acceptance Scenarios**:

1. **Given** a 320-pixel-wide screen, **When** the search bar and any results are shown, **Then** they
   are fully usable with no horizontal scrolling of the page.
2. **Given** a keyboard-only visitor, **When** they tab to the search bar, **Then** they can type,
   submit, reach every match, and choose one, without a pointer.
3. **Given** a screen-reader user, **When** a search completes, **Then** the outcome — a count of
   matches, "nothing found", or a failure — is announced without them hunting for it.
4. **Given** a screen-reader user, **When** they reach the search bar, **Then** it is labelled as a
   city search, and each match is announced with the country that distinguishes it.
5. **Given** a search is in progress, **When** the visitor waits, **Then** the page shows that it is
   searching, and does not appear frozen.
6. **Given** a keyboard or screen-reader visitor picks a match, **When** the new city loads, **Then** the
   match list clears and focus lands on the updated weather content, which identifies the city — never on
   a removed element and never on the page body.

---

### Edge Cases

- **Two matches identical in name and country**: Both are shown. The page does not deduplicate or hide
  a match on the grounds that it looks like another — the provider distinguishes them and the visitor
  may know which they want.
- **Very many matches**: A bounded number is shown, most relevant first, rather than an unbounded list.
- **Non-ASCII and accented names**: Searchable with diacritics, and displayed exactly as the provider
  returns them. The page never transliterates or strips anything itself. Note that the provider
  returns English exonyms in its name field — a search for "Zürich" or "Kraków" yields "Zurich" and
  "Krakow" — while region fields keep their local spelling, so a match may legitimately read
  "Krakow — Lesser Poland, Poland" beside an admin name spelled "Kraków". That is the provider's
  data, not a rendering fault (verified 2026-08-07, plan R3).
- **Searching for the city already shown**: Permitted, and behaves like any other search.
- **A second search submitted while one is in flight**: The visitor sees the result of the search they
  submitted last, never an earlier one arriving late and overwriting it.
- **A chosen city has no current-conditions data**: The page behaves exactly as 004 already specifies —
  the panel is omitted and the rest of the page renders.
- **A city in a timezone far from the visitor's**: Every displayed time remains the city's own local
  time; the visitor's clock and timezone never enter the calculation.
- **Saved copies of different cities**: A saved copy of one city is never shown for another. Switching
  to a city with no fresh saved copy retrieves it.
- **Whitespace-only or single-character search**: Treated as too short to search; nothing is requested
  and the visitor is told what is needed.
- **A search that never returns**: Abandoned at 10 seconds and reported as a failure. The in-progress
  indicator is never left spinning with no outcome.
- **The provider refuses the search because a rate limit was hit**: Reported as a search that could not be
  completed, on the same terms as any other failure. The visitor is not shown provider internals.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST show a search bar for city names, visible on load, positioned above the
  weather content.
- **FR-002**: System MUST show Tata, Hungary on every page load, before and independently of any
  search, and MUST NOT persist a searched city across loads.
- **FR-003**: System MUST issue a place search only on explicit submission by the visitor. It MUST NOT
  search on each keystroke, on focus, or on any timer.
- **FR-004**: System MUST NOT submit a search for empty or whitespace-only input, and MUST require a
  minimum of 2 characters.
- **FR-005**: System MUST present the places matching a search as a list from which the visitor chooses,
  and MUST NOT automatically select any match — including when exactly one is returned.
- **FR-006**: System MUST identify each match by its name, its country, and its region where the
  provider supplies one, so that same-named places are distinguishable.
- **FR-007**: System MUST show at most 10 matches per search, in the order the provider ranks them.
- **FR-008**: System MUST, on the visitor choosing a match, replace the current-conditions panel, the
  7-day forecast bar, the daily detail and the hourly strip with that place's weather.
- **FR-008a**: System MUST name the chosen place on every surface that currently names Tata: the browser
  tab title, the page description offered to search engines and link previews, the main page heading, the
  location line beneath it, the current-conditions panel heading, and the timezone label on the
  observation stamp. No surface may continue to name Tata while another place's weather is shown.
- **FR-009**: System MUST express every date and time it displays — observation stamp, day names, hourly
  tile labels, current-hour highlight, sunrise and sunset — in the *selected city's* local time, and
  MUST NOT use Tata's timezone or the visitor's own for any of them.
- **FR-010**: System MUST tell the visitor explicitly when a search returned no matches, and MUST leave
  the weather already on the page unchanged.
- **FR-011**: System MUST tell the visitor explicitly when a search could not be completed, and MUST
  leave the weather already on the page unchanged.
- **FR-011a**: System MUST abandon a search that has not returned within the same 10-second bound the
  forecast request already applies, and MUST then report it under FR-011. The in-progress indicator of
  FR-013 MUST NOT be capable of outlasting that bound.
- **FR-012**: System MUST tell the visitor when a chosen city's forecast could not be retrieved, naming
  the city, and MUST leave the search bar usable so another search can be made without a reload.
- **FR-013**: System MUST indicate that a search is in progress from submission until its outcome is
  shown.
- **FR-014**: System MUST ensure that when searches overlap, only the most recently submitted search's
  result is applied.
- **FR-015**: System MUST keep saved forecast copies separated by place, so that no place is ever shown
  another place's data, and MUST retain the existing saved-copy lifetime unchanged.
- **FR-015a**: System MUST identify a place for FR-015 by its coordinates, at the precision the forecast
  request sends them, so that the default place and any searched place are identified the same way. It
  MUST NOT identify a place by name, by country, or by any combination of the two, which the Edge Cases
  establish is not unique.
- **FR-016**: System MUST discard any previously saved forecast copy whose stored shape predates this
  feature and retrieve fresh data instead.
- **FR-017**: System MUST NOT issue any weather request beyond the one already made per place shown.
  (When a *place search* may be issued is governed by FR-003.)
- **FR-018**: System MUST announce the search bar to assistive technologies as a city search, announce
  each match with the country that distinguishes it, and announce every search outcome — match count,
  no matches, or failure — without the visitor having to hunt for it.
- **FR-019**: System MUST make the search bar and its results fully operable by keyboard alone, and MUST
  keep focus order coherent from the bar through the matches.
- **FR-019a**: System MUST, when a match is chosen, clear the match list and move keyboard focus to the
  updated weather content, which MUST identify the newly shown city to assistive technologies. Focus MUST
  NOT be left on a removed element or allowed to fall to the page body. The focus target MUST be
  programmatically focusable only and MUST NOT become a tab stop, so that FR-017 of feature 004 continues
  to hold.
- **FR-020**: System MUST keep the search bar and its results usable with no horizontal scrolling of the
  page at widths from 320 pixels through 1920 pixels.
- **FR-021**: System MUST present the search bar and results in the existing retro pixel-art visual
  language, in English.
- **FR-022**: System MUST preserve the existing behaviour of the current-conditions panel, 7-day bar,
  daily detail and hourly strip for whichever place is shown; this feature changes what place they
  describe, not how they behave.

### Visual Style

- **VS-001**: The search bar MUST read as a deliberate part of the masthead rather than as a control
  bolted above it, using the existing limited palette and pixel typeface with no smoothing or gradients.
- **VS-002**: The distinction between the search area and the weather content MUST be perceivable by
  more than colour alone.
- **VS-003**: Search outcome messages — no matches, failure, in progress — MUST be perceivable by more
  than colour alone.
- **VS-004**: The match list MUST remain legible at 320 pixels for a long name with a long country,
  wrapping rather than truncating the country that distinguishes it.

### Key Entities

- **Place**: A settlement the visitor can view weather for. Attributes: name, country, region, geographic
  coordinates, and its own timezone. Identified by its coordinates (FR-015a) — name and country are
  display attributes, not identity. Tata, Hungary is one Place and holds no special properties beyond
  being the one shown by default.
- **Search Result Set**: The ordered, bounded set of Places matching one submitted query. May be empty.
- **Forecast Set** *(existing, extended)*: Now belongs to a named Place rather than being implicitly
  Tata's, and carries the timezone its times are expressed in.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor can go from page load to another city's current conditions in under 15 seconds
  and no more than 3 interactions (type, submit, choose).
- **SC-002**: For a name matching several places, 100% of matches are distinguishable by the information
  shown, and zero are auto-selected.
- **SC-003**: Zero place searches are issued that a visitor did not explicitly submit.
- **SC-004**: 100% of displayed times, for every city, are in that city's local time; zero are in Tata's
  or the visitor's timezone.
- **SC-005**: 100% of page loads show Tata before any search.
- **SC-006**: When a search finds nothing or fails, 100% of visitors see an explicit message and zero see
  the previously shown weather replaced, blanked, or altered.
- **SC-007**: The search bar and results are fully usable by keyboard alone and with no horizontal page
  scrolling at every width from 320 through 1920 pixels.
- **SC-008**: A screen reader announces every search outcome; zero outcomes are conveyed by visual change
  alone.
- **SC-009**: Zero instances of one place's saved data being displayed for another place.
- **SC-010**: Viewing one city consumes exactly one weather request; a session that never searches
  consumes exactly the same requests as it did before this feature.
- **SC-011**: While another city's weather is shown, zero page surfaces name Tata — including the browser
  tab title and the observation stamp's timezone label.

## Assumptions

- **A searched city is not persisted.** Every load starts on Tata — see Decisions. The visitor returns to
  Tata by reloading.
- **Place lookup uses the same provider as the forecast**, whose geocoding service is free, needs no API
  key, and returns coordinates plus the timezone each place sits in. Introducing a second, paid, or
  key-bearing provider is out of bounds under Constitution IV.
- **Timezone comes from the data, not from configuration.** The forecast request asks the provider to
  express times in the chosen place's own timezone and to report the offset it used, which is what every
  existing time-handling path in the page already consumes. No timezone table is embedded in the page.
- **Search results are capped at 10** (FR-007), which is enough to disambiguate any common name without
  turning the list into a gazetteer.
- **The minimum query length is 2 characters** (FR-004), which excludes accidental single keystrokes while
  still permitting genuinely short names.
- **The page remains a single page.** No route, no URL parameter, no history entry, no modal, and no
  navigation is added. The chosen city lives only in the open page.
- **Visitors remain anonymous**: no accounts, no stored preferences, no tracking, no analytics.
- **No new weather content is introduced.** The panel, bar, daily detail and hourly strip show exactly what
  they show today, for a different place.
- **The saved copy is keyed by the place's coordinates** (FR-015a) and keeps its existing 30-minute
  lifetime. Switching between two cities within that window serves both from saved copies.
- **A bounded number of places is kept**, the oldest discarded once that number is exceeded. Saved
  copies are an optimisation, not a record, and an unbounded set of them would grow for as long as a
  visitor kept searching with nothing ever removing them. A visitor who views more cities than the
  bound inside one 30-minute window simply refetches the earliest — one request, not an error.
- **Existing saved copies are discarded on upgrade** rather than migrated, matching how every previous
  shape change in this project has been handled.

## Deployment Constraints

The site is live: `public/` is mirrored to a private S3 bucket and served through CloudFront on a custom
domain, deployed by a GitHub Actions workflow on pushes to `main` touching `weather-app-project/public/`.
Terraform for that stack lives in `infra/`.

- **DC-001**: **This feature requires an infrastructure change, and is the first that does.** The delivered
  CloudFront response-headers policy sets `connect-src 'self' https://api.open-meteo.com`. The provider's
  place-search service is served from `geocoding-api.open-meteo.com` — a *different host*, which that policy
  blocks. Verified 2026-08-07: there is no equivalent endpoint on the already-permitted host
  (`api.open-meteo.com/v1/search` returns 404), so this cannot be worked around in application code. The
  policy in `infra/cdn.tf` MUST gain the geocoding host. This is a one-line allowance, not a redesign.
- **DC-002**: The local dev server applies no content-security policy, so an implementation shipped without
  the DC-001 change would work perfectly in development and fail silently in production, with search broken
  for every visitor. This is the sharpest trap in this codebase and it has caught this project before —
  every prior feature avoided it only by never needing a second host.
- **DC-003**: The feature MUST remain deployable by copying `public/` as-is: no build step, no bundler, no
  generated asset. All new application files MUST live under `public/`, which is what the deploy trigger
  watches.
- **DC-004**: Place searches are made by the visitor's browser directly to the provider, so they never
  transit the CDN or the bucket and add no hosting cost. FR-003 and FR-017 are what keep their volume
  bounded.
- **DC-005**: The forecast request currently hard-codes `timezone=Europe/Budapest` and Tata's coordinates,
  and pins a specific forecast model for a documented reason (004 DC-005). Planning MUST verify against the
  live source that the pinned model returns complete daily, hourly and current blocks at locations well away
  from Hungary — a model pinned for its behaviour at one site is not guaranteed to cover another. If it does
  not, the choice is to record the limitation or to reconsider the pin; issuing extra requests to compensate
  is out of bounds.

## Out of Scope

- Persisting, bookmarking, favouriting, or listing recently viewed cities.
- Search-as-you-type, autocomplete suggestions, or any search not explicitly submitted.
- Detecting the visitor's location by IP, browser geolocation, or any other means.
- URL parameters, routing, deep links, or browser history entries for the chosen city.
- Comparing two cities, or showing more than one city at a time.
- Searching by postcode, coordinates, airport code, landmark, or region rather than by city name.
- Any change to what the current-conditions panel, 7-day bar, daily detail or hourly strip contain or how
  they behave.
- Unit changes: metric, English, and the page's existing formats stay exactly as they are for every city.
- Multi-language support, including localising place names or the interface to the chosen city's language.
- Any infrastructure change beyond the `connect-src` allowance of DC-001. The deploy workflow, the bucket,
  the distribution and the domain are expected to need nothing else; if planning concludes otherwise, that
  is a signal the approach has drifted.
