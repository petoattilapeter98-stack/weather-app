# Feature Specification: Current Conditions Panel

**Feature Branch**: `004-current-conditions-panel`

**Created**: 2026-08-04

**Status**: Draft

**Input**: User description: "A 'right now' current conditions panel for the Tata weather page. Place a current-conditions panel between the masthead and the existing 7-day forecast bar. It shows what the weather is doing at this moment in Tata: the current temperature at hero size, the condition sprite, the condition name, feels-like temperature, and supporting values (wind speed, wind direction, chance of rain / precipitation, humidity). It carries a visible stamp of when the observation is from, so it can never silently present stale data as 'now'."

## Clarifications

### Session 2026-08-04

Four questions were open at specification time. Each was resolved by decision rather than by asking,
and each is recorded here with its reasoning, so a later reader can see what was chosen and reopen it
deliberately rather than by accident.

- Q: A panel labelled "now" can be served from a saved copy up to 30 minutes old. Shorten the
  retention, or disclose the age? → A: **Disclose it.** Retention stays as it is and the panel carries
  the observation's own timestamp, always visible. Shortening retention is the only alternative that
  actually makes the reading fresher, and it multiplies the one recurring cost this architecture
  cannot eliminate (Constitution IV) to fix a problem that honest labelling solves outright. A panel
  that says when it is from is never wrong; a panel that is silently 29 minutes old is.
- Q: The panel's values will disagree with the current-hour tile in the hourly strip, which is a
  forecast. Reconcile them, or distinguish them? → A: **Distinguish them.** Two numbers minutes apart
  on one page, differing by a degree, read as a bug unless the page says why. The panel is labelled as
  an observation of now; the strip stays labelled as forecast. No attempt is made to make them agree,
  because they are measuring different things.
- Q: The pixel-art sprite set is sun-based with no night variants. At hero size a sun at 22:00 looks
  broken. → A: **Add night variants for the two sprites where day and night genuinely differ** — clear
  sky and partly cloudy — and reuse the existing sprite for every other condition, where rain, snow,
  fog, overcast and thunder read the same after dark. Two new sprites is a small, contained piece of
  authoring in the idiom the page already establishes; shipping a hero-sized sun at night is a visible
  defect that the small strip tiles get away with and this panel would not.
- Q: Is "chance of rain" an observation? → A: **No, and it is therefore not in the panel.** A
  probability is a forecast quantity: what the source surfaces alongside its current values is the
  prevailing hour's forecast probability, not a measurement of the present. Putting it in a panel that
  FR-014 requires to be labelled as observed conditions would place a forecast inside an observation,
  which FR-013 exists to forbid. The panel carries measured precipitation instead, which answers the
  same question in the present tense: right now it is either raining or it is not.

  *Amended 2026-08-04 during planning.* This decision originally rested on the claim that the value
  was not available as a current reading. Verified against the live source: **it is available**, and
  returns a populated percentage. The claim was wrong and is withdrawn. The decision itself stands
  unchanged, because availability was never the argument — see `research.md` R4.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Know what it is doing outside, right now (Priority: P1)

Someone in Tata opens the page to answer one question before stepping out of the door: what is it
like *now*. Today the page cannot answer it. It shows the week, it shows a chosen day's totals, it
shows an hour-by-hour timeline — and the visitor has to find today, find the tile marked as the
current hour, and read a forecast for it. A panel above the forecast answers the question before they
do anything at all: a large current temperature, the condition sprite, the condition in words, what
it feels like, and the wind and humidity behind it.

**Why this priority**: This is the feature, and it is the question a weather page exists to answer. It
stands alone: with no other story built, the page has gained the thing a visitor most often came for,
and gained it without a single interaction.

**Independent Test**: Load the page and confirm that, before scrolling or clicking anything, the
current temperature, condition and feels-like temperature for Tata are readable at the top of the
page.

**Acceptance Scenarios**:

1. **Given** a visitor loads the page, **When** it finishes loading, **Then** a current-conditions
   panel is shown above the 7-day forecast bar, without the visitor scrolling or interacting.
2. **Given** the panel is shown, **When** the visitor reads it, **Then** it carries the current
   temperature, a weather sprite, the condition in words, the feels-like temperature, the wind speed,
   the wind direction, the measured precipitation, and the relative humidity — each with a
   plain-language label and an explicit unit.
3. **Given** the panel is shown, **When** the visitor takes it in, **Then** the current temperature is
   the single most prominent number on the page, larger than any temperature in the forecast bar.
4. **Given** the panel is shown, **When** the visitor looks below it, **Then** the 7-day bar, the daily
   detail table and the hourly strip are all present and behave exactly as they did before.
5. **Given** it is dark in Tata, **When** the condition is clear or partly cloudy, **Then** the panel's
   sprite shows a night variant rather than a sun.

---

### User Story 2 - Never be misled about how fresh "now" is (Priority: P2)

The page keeps a saved copy of the forecast to avoid re-asking the provider on every visit, so a
returning visitor can be shown data retrieved some minutes ago. For a seven-day forecast that is
harmless. For a panel that claims to describe this moment it is not: a visitor deciding whether to
take a coat deserves to know the reading is from 22 minutes ago, and deserves to be told plainly when
the page is showing a saved copy because the provider could not be reached at all.

**Why this priority**: Without it the panel is capable of lying, which is worse than not having a
panel. It needs P1 to exist before there is anything to stamp, and it is what makes P1 safe to ship.

**Independent Test**: Load the page twice within the retention window and confirm the second load shows
the same observation with a visible timestamp identifying when that observation was taken, and that the
timestamp does not silently advance to the present.

**Acceptance Scenarios**:

1. **Given** the panel is shown, **When** the visitor reads it, **Then** it states the time the
   observation describes, in Tata local time, without the visitor interacting.
2. **Given** a saved copy is being shown, **When** the visitor reads the observation time, **Then** it
   names the moment the observation was taken, never the moment the page was loaded.
3. **Given** the observation is older than the freshness threshold, **When** the panel is shown,
   **Then** it additionally carries a plain statement that the reading is not current, distinct from
   the timestamp itself.
4. **Given** the provider cannot be reached and a saved copy is shown, **When** the panel is rendered,
   **Then** the existing saved-forecast notice remains, and the panel's own observation time reflects
   the saved observation rather than the present moment.
5. **Given** the visitor leaves the page open past the freshness threshold, **When** they look back at
   it, **Then** they are not shown a stale reading presented as current.

---

### User Story 3 - Read it anywhere, and never mistake it for the forecast (Priority: P3)

A visitor on a 320-pixel phone, using a keyboard or a screen reader, gets the same answer as anyone
else — and no visitor, on any device, comes away thinking the observed temperature and the hourly
strip's forecast for the same hour are the same claim about the world.

**Why this priority**: The page's existing accessibility and narrow-screen behaviour are established and
must not regress. The observation/forecast distinction belongs here because it is precisely at small
widths, where the panel and the strip crowd together, that confusing them is easiest.

**Independent Test**: At 320 pixels wide, confirm the whole panel is readable with no sideways page
scrolling; with a screen reader, confirm every value is announced as a labelled pair and the panel
announces itself as current conditions rather than as part of the forecast.

**Acceptance Scenarios**:

1. **Given** a 320-pixel-wide screen, **When** the panel is shown, **Then** it is fully readable with no
   horizontal scrolling of the page and no value clipped or truncated.
2. **Given** a screen-reader user, **When** they reach the panel, **Then** it is announced as the current
   conditions for Tata, distinctly from the 7-day forecast that follows it.
3. **Given** a screen-reader user, **When** they read the panel, **Then** every value is announced as a
   labelled label/value pair with its unit, never as a bare number.
4. **Given** any visitor, **When** they compare the panel against the hourly strip's tile for the same
   hour, **Then** the page makes clear that one is an observation of now and the other a forecast, so a
   difference between them does not read as an error.
5. **Given** a keyboard-only visitor, **When** they tab through the page, **Then** the panel introduces
   no new focus stops, because it carries no controls.

---

### Edge Cases

- **No current data in an otherwise good response**: The rest of the page renders exactly as it does
  today and the panel is omitted entirely rather than shown empty or filled with dashes. A visitor
  loses the new panel and nothing else.
- **Some current values missing**: The values that were supplied are shown; each one that was not is
  marked unavailable in place, never omitted, never zero, and never backfilled from the forecast.
- **The temperature itself is missing**: The panel has no headline to show and is omitted, on the same
  terms as a missing current block. A panel whose largest element is an unavailable marker is worse
  than no panel.
- **Saved copy older than the freshness threshold**: Shown, stamped, and additionally called out as not
  current (FR-011). Never hidden — a reading from 40 minutes ago that says so is more useful than a
  blank space.
- **Provider unreachable with no saved copy**: The existing unavailable-forecast message stands alone
  and no panel appears, matching the page's current behaviour.
- **Night**: Clear and partly-cloudy conditions use their night sprite. Every other condition reuses its
  existing sprite, which reads correctly after dark.
- **Day/night indicator missing**: The panel falls back to the daytime sprite rather than guessing from
  the visitor's own clock, which would be wrong for anyone reading Tata's weather from another timezone.
- **Zero values**: Calm wind, no precipitation, and a temperature of exactly zero render as measured
  values, not as blanks or unavailable markers. This is the same 0-versus-unavailable discipline the
  daily and hourly detail already hold to.
- **Sub-zero and extreme values**: Negative temperatures render in full without breaking the panel's
  layout at any supported width.
- **Clock rollover while the page is open**: The observation time is a property of the observation and
  does not advance on its own. It changes only when new data arrives.
- **Observation minutes past the hour**: The observation time is stated as the provider reports it,
  including minutes, rather than being rounded to an hour — rounding would make it look like the hourly
  forecast it is deliberately distinguished from.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST show a current-conditions panel positioned between the page masthead and the
  7-day forecast bar, visible on load with no visitor interaction.
- **FR-002**: System MUST show in that panel exactly these eight values and no others: the current
  temperature, the weather condition as a sprite, the condition in words, the feels-like temperature,
  the wind speed, the wind direction, the measured precipitation, and the relative humidity. Adding a
  ninth value requires a spec change.
- **FR-003**: System MUST present the current temperature as the most visually prominent value on the
  page, larger than any temperature shown in the forecast bar, the daily detail, or the hourly strip.
- **FR-004**: System MUST present every value in the panel with a plain-language label and an explicit
  unit, in the same metric units and English conventions the rest of the page already uses.
- **FR-005**: System MUST state, in the panel, the time the observation describes, in Tata local time
  and to the minute, visible without interaction.
- **FR-006**: System MUST derive the observation time from the data itself, never from the time the page
  was loaded or rendered, so a saved copy always names the moment it was actually taken.
- **FR-007**: System MUST retrieve the current values in the same single data retrieval that already
  populates the forecast bar, the daily detail and the hourly strip, from the same source and the same
  host. It MUST NOT add a second request, and MUST NOT retrieve them from any other host (see
  Deployment Constraints, DC-001).
- **FR-008**: System MUST NOT increase the number of weather-data requests a visitor's session makes,
  relative to the same session before this feature.
- **FR-009**: System MUST mark any individual current value the source did not supply as unavailable, in
  place and with its label intact, rather than omitting it, substituting a default, or showing zero.
- **FR-010**: System MUST omit the panel entirely — leaving the rest of the page exactly as it is today —
  when the source supplies no current data at all, or supplies no current temperature. It MUST NOT show
  an empty panel, a panel of unavailable markers, or invented values.
- **FR-011**: System MUST additionally state that the reading is not current, distinctly from the
  timestamp of FR-005, whenever the observation is older than the freshness threshold.
- **FR-012**: System MUST continue to show the 7-day bar, the daily detail table and the hourly strip with
  unchanged contents, layout and behaviour; this feature adds a panel above them and changes nothing
  below it.
- **FR-013**: System MUST NOT populate any panel value from forecast data. Every value in the panel is an
  observation or is marked unavailable. In particular, a value absent from the current data MUST NOT be
  filled from the hourly forecast for the corresponding hour.
- **FR-014**: System MUST visually and textually distinguish the panel as current observed conditions from
  the forecast content below it, so a discrepancy between the panel and the hourly strip's tile for the
  same hour does not read as an error.
- **FR-015**: System MUST use a night variant of the weather sprite for clear and partly-cloudy conditions
  when the source reports it is not daylight in Tata, and MUST use the existing sprite for every other
  condition. When the source does not report daylight state, the system MUST use the daytime sprite
  rather than inferring it from the visitor's own clock or timezone.
- **FR-016**: System MUST announce the panel to assistive technologies as the current conditions for Tata,
  distinctly from the forecast, and MUST expose every value as a labelled label/value pair with its unit.
- **FR-017**: System MUST introduce no new keyboard focus stops; the panel carries no controls and is not
  interactive.
- **FR-018**: System MUST keep the panel fully readable with no horizontal scrolling of the page at screen
  widths from 320 pixels through 1920 pixels, with no value clipped or truncated.
- **FR-019**: System MUST present the panel in the same retro pixel-art visual language as the rest of the
  page, and MUST present all its text in English.
- **FR-020**: System MUST discard any previously saved forecast copy whose stored shape predates this
  feature, and retrieve fresh data instead, rather than rendering a partial page from it.
- **FR-021**: System MUST NOT refresh the panel on a timer or re-request data while the page is open; the
  panel updates only when the page's existing data-loading path runs.

### Visual Style

- **VS-001**: The panel MUST read as a single hero statement — one dominant temperature with its supporting
  values subordinate to it — rather than as another table of label/value rows competing with the daily
  detail below.
- **VS-002**: The panel MUST use the existing limited retro colour palette and pixel typeface, with no
  smoothing, gradients, or photographic imagery introduced.
- **VS-003**: The night sprite variants MUST be authored in the established idiom: grid-aligned pixel blocks
  on the same 16-unit square as the existing sprites, recolouring with the page's palette rather than
  carrying colours of their own.
- **VS-004**: The distinction between the observed panel and the forecast content below it MUST be
  perceivable by more than colour alone.
- **VS-005**: The staleness statement of FR-011 MUST be perceivable by more than colour alone, and MUST NOT
  rely on the visitor noticing and interpreting the timestamp themselves.
- **VS-006**: The hero temperature MUST remain legible and uncropped at 320 pixels wide, including at its
  widest rendering — a negative two-digit value with its unit.

### Key Entities

- **Current Conditions**: What the weather is doing at one moment at the fixed location. Attributes: the
  moment it describes, weather condition, whether it is daylight, temperature, feels-like temperature,
  wind speed, wind direction, measured precipitation, relative humidity, and an availability marker per
  value. Distinct in kind from a Daily or Hourly Forecast: it describes the present rather than predicting
  a period.
- **Forecast Set** *(existing, extended)*: The page's whole weather payload, now additionally carrying at
  most one Current Conditions alongside its seven days. A Forecast Set with no Current Conditions is valid
  and renders the page as it exists today.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor can state the current temperature and condition in Tata within 5 seconds of the page
  loading, with zero interactions.
- **SC-002**: The feature adds no recurring data cost: a session that views the panel consumes exactly the
  same number of weather-data requests as the same session did before the feature existed.
- **SC-003**: 100% of panel renderings state the time the observation describes, and zero present an
  observation time later than the moment it was actually taken.
- **SC-004**: When the shown observation is older than the freshness threshold, 100% of visitors see an
  explicit statement that it is not current, in addition to the timestamp.
- **SC-005**: When current data is unavailable, 100% of visitors see the page exactly as it exists today,
  and zero see an empty panel, a panel of dashes, or fabricated values.
- **SC-006**: The panel is fully readable with no horizontal page scrolling at every width from 320 through
  1920 pixels.
- **SC-007**: A screen reader announces the panel as current conditions distinctly from the forecast, and
  announces 100% of its values as labelled pairs with units.
- **SC-008**: Adding the panel introduces zero new keyboard focus stops on the page.
- **SC-009**: Zero values shown in the panel originate from forecast data; every value is either an
  observation or explicitly marked unavailable.
- **SC-010**: At night, 100% of clear and partly-cloudy renderings show a night sprite, and zero show a sun.

## Assumptions

- **The freshness threshold is 30 minutes**, measured from the observation's own timestamp. Beyond that,
  an observation stops being a fair answer to "what is it like now" and FR-011's statement applies.

  *Amended 2026-08-04 during planning; was 20 minutes.* Verified against the live source: the
  observation is quantized to 15-minute steps, so up to 15 minutes of age is inherent and normal before
  the page's own retention adds anything. A 20-minute threshold measured from the observation would
  therefore fire for roughly 58% of the retention window, marking ordinary freshly-fetched data as not
  current and turning FR-011's notice into wallpaper. At 30 minutes it fires for roughly the last
  quarter of the window, where the reading is genuinely old. See `research.md` R2.
- **Data retention is unchanged.** The saved copy keeps its existing lifetime. This feature discloses age
  rather than reducing it, per the first Clarifications decision.
- **The current values are retrieved in the same request that already populates the rest of the page**, so
  the payload grows but the request count does not — consistent with the constitution's cost-conscious
  principle, and with the same choice made in features 002 and 003.
- **"Chance of rain" is not a panel value.** It is a forecast quantity and cannot be observed; measured
  precipitation stands in its place (FR-002). The hourly strip continues to carry precipitation chance,
  where it belongs.
- **Wind direction is a compass label** (e.g. "NW"), and units follow the page's existing conventions:
  Celsius, millimetres, kilometres per hour, percentages, and Tata local time — matching features 002 and
  003 exactly, so no new units or formats are introduced.
- **Two new sprites are authored**: night variants of clear and partly cloudy. No other new artwork is
  introduced, and no existing sprite changes.
- **The panel is not interactive.** It carries no controls, no toggle, no refresh button, and no expandable
  detail. Everything it has to say is visible at once.
- **The panel appears above the forecast bar** and pushes the existing content down. No existing element
  moves horizontally, changes size, or changes behaviour.
- **The page's existing saved copy is discarded on upgrade** rather than migrated, matching how every
  previous shape change in this project has been handled: the discarded copy costs one retrieval to replace.
- **Observation freshness is a property of the source's data**, not of the page. The page reports what the
  source says the observation time is and does not attempt to correct, round, or improve it.
- **The feature extends the existing single page**; no new page, route, modal, or navigation is added.
- **Visitors remain anonymous**, with no accounts, stored preferences, tracking, or analytics introduced by
  this feature.

## Deployment Constraints

The site is already live: `public/` is mirrored to a private S3 bucket and served through CloudFront on a
custom domain, deployed by a GitHub Actions workflow on every push to `main` that touches
`weather-app-project/public/`. Terraform for that stack lives in `infra/`. Five consequences bear on this
feature, and none of them require an infrastructure change:

- **DC-001**: The delivered site enforces a content-security policy whose only permitted outbound destination
  is the single forecast host the page already calls. Current values MUST therefore come from that same host
  (FR-007). This remains the sharpest deployment trap in this codebase: the local dev server applies no such
  policy, so an implementation pointed at a different host would work perfectly in development and fail
  silently in production.
- **DC-002**: The feature MUST remain deployable by copying `public/` as-is. It MUST NOT introduce a build
  step, a bundler, or a generated asset — including for the two new sprites, which must be authored as source
  rather than generated.
- **DC-003**: All new files MUST live under `public/`, which is what the deploy trigger watches and what the
  mirror copies. Work landing outside it ships nothing.
- **DC-004**: The larger payload carries no hosting cost: the browser calls the forecast provider directly, so
  that response never transits the CDN or the bucket, and FR-008 holds the request count flat. The current
  block is a single set of scalars and is expected to add well under a kilobyte to a response already measured
  at about 11 KB.
- **DC-005**: **Verification required during planning, not a licence to change scope.** The existing request
  pins a specific forecast model, for a documented reason: the source's automatic selection ran materially
  warm overnight at this location, and the two better-scoring alternatives return no UV data at all. That pin
  is a request-level parameter and will therefore apply to the current values too. Planning MUST verify
  against the live source that the pinned model supplies a current block, that it supplies each value FR-002
  requires, and how far behind the present its observation time runs. If the pinned current data proves
  materially worse than the source's default, the options are to accept it and record the limitation, or to
  reconsider the pin for the whole request. Issuing a second request to work around it is out of bounds — that
  would break FR-007 and FR-008, and is a signal the approach has drifted rather than a permitted escape.

## Out of Scope

- Auto-refreshing the panel on a timer, polling, or any background update while the page is open.
- Any panel value beyond the eight listed in FR-002 — for example pressure, visibility, cloud cover, dew
  point, gusts, air quality, or a "feels like" narrative.
- Reconciling, averaging, or otherwise making the observed values agree with the hourly forecast.
- Sunrise and sunset in the panel; they remain in the daily detail table where they already are.
- Changes to the 7-day forecast bar, the daily detail table, or the hourly strip's contents, layout, or
  behaviour.
- Charts, graphs, sparklines, trend arrows, or "rising / falling" indicators.
- Historical observations, or any record of what the conditions were before this page load.
- Notifications or alerts based on current conditions.
- Location search or any location other than Tata, Hungary.
- Changes to the hosting stack or the deploy pipeline. The Terraform in `infra/` and the deploy workflow are
  expected to need no change at all for this feature (see Deployment Constraints); if planning concludes
  otherwise, that is a signal the approach has drifted rather than a licence to edit infrastructure.
- Multi-language support.
