# Feature Specification: Hourly Detail for the Selected Day

**Feature Branch**: `003-hourly-forecast-detail`

**Created**: 2026-08-03

**Status**: Draft

**Input**: User description: "On a new brench I would like to add a new feature. I would like to extend the "Selected-Day Forecast" functionality with hourly details. The new extension would show the expected weather forecast values for each and every our of the selected day. It should be user friendly how the values showed, not just a big table showing too much data."

## Clarifications

### Session 2026-08-03

- Q: Where do the chosen hour's nine values appear? → A: In a panel directly below the strip, mirroring the existing day-bar → detail-table pattern; the strip itself never moves or reflows when an hour is chosen.
- Q: On switching days, does the chosen hour carry over or reset? → A: Carries over — the same clock hour is kept across day switches (16:00 → 16:00), falling back to the nearest available hour when that hour does not exist on the new day. First load starts at the current hour.
- Q: How does keyboard focus move through the ~24 hour tiles? → A: Every tile is an ordinary Tab stop, matching the day bar, plus a "skip the hourly forecast" link before the strip so nobody is forced to step through all 24. No roving focus or arrow-key widget machinery.
- Q: How many hours must be visible at once at 320px? → A: At least 6 — a quarter of the day in view, with full "16:00" hour labels still legible. This is the measurable form of VS-001's "scannable".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See how the day unfolds, at a glance (Priority: P1)

A visitor has picked a day in the 7-day bar and read its all-day summary, but "12 mm of rain" does
not say *when* — morning drizzle and an evening downpour look identical in a daily total. Below the
day's detail table, a compact hour-by-hour strip shows the whole day as a single readable timeline:
one small pixel tile per hour carrying the hour, its weather sprite, its temperature, and its
chance of rain. The visitor reads the shape of the day in one sweep, without hunting through rows
of numbers.

**Why this priority**: This is the feature. It answers "when during the day?" — the one question the
daily table structurally cannot. It stands alone: even with no way to inspect an individual hour,
the strip already turns a day total into a timeline.

**Independent Test**: Select any day and confirm a compact strip appears below the detail table with
one tile per hour of that day, each tile showing the hour, a weather sprite, a temperature, and a
precipitation chance — readable in a single pass with no expanding, tapping, or scrolling of the
page.

**Acceptance Scenarios**:

1. **Given** a day is selected, **When** the visitor looks below the detail table, **Then** an
   hourly strip for that same day is shown, covering every hour of that day in chronological order.
2. **Given** the hourly strip is shown, **When** the visitor reads any hour tile, **Then** it shows
   the hour of day, a weather sprite, a temperature, and a chance of precipitation — and nothing
   more.
3. **Given** the visitor selects a different day, **When** the detail table updates, **Then** the
   hourly strip updates to the newly selected day in the same instant, with no hours of the
   previous day remaining.
4. **Given** the currently selected day is today, **When** the strip is first shown, **Then** the
   current hour is among the hours the visitor sees first, without them having to scroll to find it.
5. **Given** the currently selected day is today, **When** the visitor looks at hours already
   passed, **Then** those hours are visibly de-emphasised relative to the hours still to come, and
   remain readable.
6. **Given** the hourly strip is shown, **When** the visitor reads it, **Then** the daily detail
   table above it stays visible and unchanged — the strip adds to the day's detail rather than
   replacing it.

---

### User Story 2 - Look closely at one hour (Priority: P2)

Having spotted from the strip that rain arrives around 16:00, the visitor wants that hour in full —
how warm it will feel, how hard the wind blows and from where, how much rain, how humid. Choosing
an hour opens its full set of values in one place, right there, without leaving the day.

**Why this priority**: This is what keeps the strip compact and honest to the "not a big table"
requirement: every hour carries four values at a glance, and its full detail only on request. It
needs the strip (P1) to exist before there is an hour to choose.

**Independent Test**: Choose several different hours in turn and confirm that each time, the full
value set for exactly that hour is shown, labelled with the hour it describes, and that the
previous hour's values are gone.

**Acceptance Scenarios**:

1. **Given** the hourly strip is shown, **When** the visitor chooses an hour, **Then** the full
   value set for that hour is shown in a panel directly below the strip, labelled with the hour and
   the day it belongs to.
2. **Given** an hour is chosen, **When** the visitor chooses a different hour, **Then** the values
   are replaced with the newly chosen hour's and none of the previous hour's values remain.
3. **Given** an hour is chosen, **When** the visitor looks at the strip, **Then** that hour's tile
   is visually marked as the chosen one, distinguishable from the other hours.
4. **Given** an hour is chosen, **When** the values appear, **Then** the update happens without a
   page reload, without any visible waiting or loading state, and without the strip shifting
   position or the tile the visitor chose moving under their finger.
5. **Given** the visitor chooses an hour, **When** they then select a different day, **Then** the
   same clock hour stays chosen on the new day and its values are shown, so the visitor can compare
   the same moment across days without re-choosing the hour.
6. **Given** the visitor has chosen an hour, **When** they select a different day, **Then** every
   value shown belongs to the new day, never to the previously selected day.
7. **Given** an hour's values are shown, **When** the visitor reads them, **Then** every value
   carries a plain-language label and an explicit unit.

---

### User Story 3 - Reach the hours without a mouse, and on a phone (Priority: P3)

A visitor using a keyboard, a screen reader, or a 320-pixel-wide phone can read the day's timeline
and inspect any hour just as effectively as a desktop visitor with a mouse — including reaching
hours that start off-screen.

**Why this priority**: Two dozen tiles in a horizontal strip is precisely the pattern that strands
keyboard and small-screen visitors. The concept must work first, but shipping a timeline only usable
by mouse on a wide screen would regress the accessibility the page already has.

**Independent Test**: Using only a keyboard, move through the hours of a selected day, choose one,
and confirm its values appear and are announced by a screen reader. Repeat at a 320-pixel-wide
screen, confirming every hour is reachable and the page itself never scrolls sideways.

**Acceptance Scenarios**:

1. **Given** a keyboard-only visitor, **When** they move focus into the hourly strip, **Then** every
   hour of the selected day is reachable by Tab alone and the focused hour is clearly indicated.
2. **Given** a keyboard-only visitor who does not want to read the hours, **When** they reach the
   skip link before the strip and activate it, **Then** focus moves past every hour tile and the
   link is visible while it holds focus.
3. **Given** an hour has keyboard focus, **When** the visitor activates it, **Then** that hour is
   chosen and its full values are shown.
4. **Given** an hour outside the visible portion of the strip receives focus, **When** it is
   focused, **Then** it is brought into view automatically.
5. **Given** a screen-reader user chooses an hour, **When** the values update, **Then** the change
   is announced, and each value is readable as a labelled label/value pair.
6. **Given** a visitor on a 320-pixel-wide screen, **When** the hourly strip is shown, **Then** the
   whole feature is usable with no horizontal scrolling of the *page* — any sideways movement
   happens inside the strip alone.
7. **Given** a visitor who has requested reduced motion, **When** the strip moves to bring an hour
   into view, **Then** it moves instantly rather than animating.

---

### Edge Cases

- **Today's past hours**: Hours earlier than the current hour on today's date are shown and remain
  choosable, but are visually de-emphasised so the visitor's eye lands on what is still ahead.
- **Clock-change days**: Hungary's clocks change twice a year, so a wall-clock day there is
  sometimes 23 or 25 hours. The forecast source does not model this: it returns a uniform 24-hour
  grid at one fixed UTC offset (verified 2026-08-03, both directions). The strip renders what the
  source supplies, so on the days following a transition the hour labels can sit one hour away from
  true Hungarian wall-clock time until the next data refresh corrects the offset. This is a source
  limitation, is shared with the existing daily sunrise and sunset values, and is accepted rather
  than corrected — see Deployment Constraints and `research.md` R2.
- **Carrying an hour onto a day that lacks it**: When the visitor's chosen clock hour is absent from
  the newly selected day, the nearest available hour is chosen instead. This never triggers with the
  current source's uniform grid, but the rule is implemented rather than assumed away.
- **A day with no forecast data**: When a placeholder day is selected, the hourly area shows a clear
  "not available" message, not an empty strip or invented hours.
- **Missing individual hourly values**: When the data source supplies some but not all values for an
  hour, the available values are shown and each missing one is marked unavailable rather than
  omitted or shown as zero.
- **Hourly data missing for a day that has daily data**: The daily detail table continues to work
  unchanged, and only the hourly area shows its unavailable message — the day's existing detail is
  never lost because the hourly extension could not be filled.
- **Forecast fails to load**: When the forecast cannot be retrieved at all, no hourly strip is
  shown; the existing unavailable-forecast message stands alone.
- **The hour rolls over while the page is open**: When the clock passes into a new hour, the
  current-hour marking follows it at the next data refresh rather than pointing at a past hour.
- **Data refresh with an hour chosen**: When the forecast data refreshes while the page is open, the
  visitor's chosen day and hour stay chosen and their values update in place.
- **Extreme or zero values**: Zero precipitation, calm wind, and sub-zero feels-like temperatures
  render as meaningful values, not as blanks or missing-data markers.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST show an hourly strip for the currently selected day, positioned directly
  below that day's detail table.
- **FR-002**: System MUST show one tile per hour that the selected day actually contains, in
  chronological order, covering every hour of that day with none omitted.
- **FR-003**: System MUST limit each hour tile to exactly four values: the hour of day, a weather
  sprite for that hour's condition, the temperature, and the chance of precipitation. Adding a
  fifth value to the tile requires a spec change.
- **FR-004**: System MUST update the hourly strip to the newly selected day whenever the visitor
  changes the selected day, in the same update as the detail table.
- **FR-005**: System MUST keep the daily detail table visible and unchanged when the hourly strip
  is shown; the strip extends the day's detail rather than replacing any part of it.
- **FR-006**: Users MUST be able to choose any single hour from the strip, by pointer or by
  keyboard.
- **FR-007**: System MUST show the chosen hour's values in a panel positioned directly below the
  hourly strip, containing exactly these nine values and no others: temperature, feels-like
  temperature, condition description, chance of precipitation, precipitation amount, wind speed,
  wind direction, relative humidity, and UV index. Adding a tenth value requires a spec change.
- **FR-008**: System MUST label the chosen hour's values with the hour and the day they describe, so
  they cannot be confused with another hour or another day.
- **FR-009**: System MUST allow exactly one hour to be chosen at a time, and MUST visually
  distinguish the chosen hour's tile from every other tile.
- **FR-010**: System MUST always have an hour chosen while the selected day has hourly data, so
  hourly values are visible without further interaction. On first load the chosen hour is the
  current hour. When the visitor selects a different day, the system MUST keep the same clock hour
  on the newly selected day, falling back to the nearest available hour of that day when that exact
  hour does not exist.
- **FR-011**: System MUST bring the chosen hour into view within the strip whenever a day is
  selected, without the visitor having to scroll to find it.
- **FR-012**: System MUST visually de-emphasise hours already past on today's date while keeping
  them readable and choosable.
- **FR-013**: System MUST update the chosen hour's values in place, without a page reload and with
  no visible loading state, and MUST NOT move, resize, or reflow the strip or scroll the page when
  the chosen hour changes — the tile the visitor just chose stays exactly where they touched it.
- **FR-014**: System MUST NOT require any additional weather-data request when the visitor changes
  the selected day or the chosen hour; all hourly data for all 7 days MUST arrive in the same
  retrieval, from the same forecast source and host the page already calls, that populates the
  forecast bar and the daily detail. Retrieving hourly values from any other host is out of bounds
  (see Deployment Constraints).
- **FR-015**: System MUST present every hourly value with a plain-language label and an explicit
  unit, in the same metric units the daily detail already uses.
- **FR-016**: System MUST mark any individual hourly value the data source did not supply as
  unavailable, rather than omitting it or substituting a default.
- **FR-017**: System MUST show a clear "not available" message in the hourly area — never an empty
  strip, zeros, or invented hours — when the selected day has no forecast data, or has daily data
  but no hourly data. In the latter case the daily detail table MUST continue to work unchanged.
- **FR-018**: System MUST make every hour tile an ordinary keyboard stop in document order, each
  with a clearly visible focus indicator, and MUST bring a focused off-screen hour into view
  automatically. The strip MUST NOT require arrow keys or any non-standard key to operate.
- **FR-018a**: System MUST provide a skip link before the strip that moves focus past all hour tiles,
  so a keyboard visitor is never forced to step through every hour to continue through the page. The
  link MUST be visible whenever it holds focus, and MAY be hidden otherwise.
- **FR-019**: System MUST convey the chosen hour to assistive technologies and announce changes to
  the hourly values when a different hour or day is chosen.
- **FR-020**: System MUST keep the visitor's chosen day and hour when the forecast data is refreshed
  while the page remains open, falling back to the nearest available hour per FR-010 if that hour is
  no longer present.
- **FR-021**: System MUST keep the whole feature usable with no horizontal scrolling of the page at
  screen widths from 320 pixels through 1920 pixels; any sideways movement MUST be confined to the
  hourly strip itself.
- **FR-022**: System MUST animate movement within the strip smoothly by default, and MUST make it
  instant instead when the visitor has requested reduced motion.
- **FR-023**: System MUST present the hourly strip and the chosen hour's values in the same retro
  pixel-art visual language as the rest of the page, and MUST present all their text in English.
- **FR-024**: System MUST render exactly the hours the forecast source supplies for the selected
  day, whatever their number, rather than assuming a fixed 24. It MUST NOT pad a short day with
  invented hours nor truncate a long one.

  *Amended 2026-08-03 during planning.* This requirement previously demanded 23 or 25 hours on
  clock-change days. Verified against the live source: it returns a uniform 24-hour grid at a fixed
  UTC offset and never 23 or 25, in either transition direction, with no repeated timestamps. The
  original wording was therefore unimplementable. The consequence is recorded as a known limitation
  under Deployment Constraints; the requirement now constrains the system to follow the source
  rather than to invent a calendar the source does not model.

### Visual Style

- **VS-001**: The hourly strip MUST read as a single scannable timeline of small tiles, not as a
  dense grid of numbers; a visitor MUST be able to take in the day's shape without reading every
  tile individually. Concretely, at least 6 consecutive hours MUST be visible at once at a
  320-pixel-wide screen, and more as the screen widens.
- **VS-002**: The chosen-hour indication and the focus indicator MUST be expressed in the
  established pixel-art idiom (chunky border, inverted palette block, or pixel marker) rather than a
  smooth or modern-styled highlight.
- **VS-003**: The strip and the hourly values MUST use the existing limited retro colour palette and
  pixel typeface, with no smoothing or gradients introduced.
- **VS-004**: The chosen-hour indication, and the distinction between past and upcoming hours, MUST
  each be perceivable by more than colour alone.
- **VS-005**: Hour labels and values MUST remain legible at the tile size used, including at the
  narrowest supported screen width, where the hour MUST still read as a full clock time (for example
  "16:00") rather than an abbreviated one; decoration MUST NOT reduce legibility.
- **VS-006**: When the strip extends beyond the visible area, it MUST be visually apparent that more
  hours exist in that direction.

### Key Entities

- **Hourly Forecast**: The expected weather for one hour of one day. Attributes: the hour it
  describes, weather condition, temperature, feels-like temperature, chance of precipitation,
  precipitation amount, wind speed, wind direction, relative humidity, UV index, and an availability
  marker per value.
- **Hour Selection**: Which single hour of the selected day the visitor is currently inspecting.
  Exactly one hour is chosen whenever the selected day has hourly data.
- **Daily Forecast** *(existing, extended)*: A day in the forecast bar, now additionally carrying
  the ordered list of its Hourly Forecasts — however many the source supplies for that date, which
  is 24 in practice.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor can tell at what time of day rain, the daily peak temperature, or the
  strongest wind is expected on a chosen day, within 10 seconds of selecting that day and using at
  most one further interaction.
- **SC-002**: Choosing an hour or switching days feels instantaneous — the hourly strip and values
  show the new content within 100 milliseconds, with no perceptible loading state, at all supported
  screen sizes.
- **SC-003**: The feature adds no recurring data cost: a session in which every day and every hour
  is inspected consumes no more weather-data requests than a session with no interaction at all.
- **SC-004**: For 100% of day selections, the hours shown in the strip belong to the day named in
  the detail table above it, and their count matches the number of hours the forecast source
  supplies for that day.
- **SC-005**: The strip and the hourly values are usable with no horizontal scrolling of the page at
  screen widths from 320 through 1920 pixels.
- **SC-006**: A keyboard-only visitor can reach and choose every hour of a selected day with no
  pointer device and no keys beyond Tab and Enter/Space, can move past the whole strip in a single
  activation, and a screen reader announces both the chosen hour and its updated values.
- **SC-007**: When a selected day has no hourly data, 100% of visitors see an explicit unavailable
  message, zero see blank or fabricated hours, and the day's existing daily detail table remains
  fully readable.
- **SC-008**: On first viewing today's hourly strip, the current hour is visible without the visitor
  scrolling the strip.
- **SC-009**: A visitor comparing the same clock hour across all 7 days can do so with exactly one
  interaction per day — selecting the day — and never has to re-choose the hour.
- **SC-010**: At a 320-pixel-wide screen, at least 6 consecutive hours are visible in the strip
  without scrolling it, each showing a full clock-time label, its sprite, its temperature and its
  rain chance.

## Assumptions

- **"User friendly, not a big table" is read as a two-level presentation**: a compact scannable
  strip of one small tile per hour carrying four values (FR-003), with the full nine-value set shown
  for one chosen hour on request (FR-007). A 24-row × 9-column table of every value for every hour
  is explicitly what this feature avoids.
- Hourly data covers all 7 forecast days, not just today, so the strip works identically for every
  selectable day.
- Hourly values are retrieved in the same request that already populates the forecast bar and the
  daily detail, so the feature adds no recurring data-provider cost — consistent with the
  constitution's cost-conscious principle. The response grows, but the number of requests does not.
- The existing weather data provider covers all nine listed values at hourly granularity for Tata.
  Any value it cannot supply is shown as unavailable rather than causing the feature to fail.
- Units follow the existing conventions: Celsius for temperature, millimetres for precipitation,
  kilometres per hour for wind, percentages for precipitation chance and humidity, a compass label
  (e.g. "NW") for wind direction, and Tata local time for hour labels.
- Hours are labelled in 24-hour local time (e.g. "16:00"), matching the page's existing English,
  metric, Tata-local conventions.
- The chosen hour is not remembered across page reloads or between visits; every fresh load starts
  on the current day and the current hour, and the carry-over of FR-010 applies only within a single
  page visit. No new stored preference is introduced.
- The strip is horizontally scrollable within its own bounds on narrow screens; the page itself
  never scrolls sideways.
- The weather sprite on each hour tile is drawn from the existing sprite set already used by the
  forecast bar, applied to that hour's condition. No new sprites are introduced.
- The feature extends the existing single page; no new page, route, modal, or navigation is added.
- Visitors remain anonymous, with no accounts, tracking, or analytics introduced by this feature.

## Deployment Constraints

The site is already live: `public/` is mirrored to a private S3 bucket and served through
CloudFront on a custom domain, deployed by a GitHub Actions workflow on every push to `main` that
touches `weather-app-project/public/`. Terraform for that stack lives in `infra/`. Four
consequences bear on this feature, and none of them require an infrastructure change:

- **DC-001**: The delivered site enforces a content-security policy whose only permitted outbound
  destination is the single forecast host the page already calls. Hourly values MUST therefore come
  from that same host (FR-014). This is the feature's sharpest deployment trap: the local dev server
  applies no such policy, so an hourly implementation pointed at a different host would work
  perfectly in development and fail silently in production, showing an empty page and a console
  error no visitor would report.
- **DC-002**: The feature MUST remain deployable by copying `public/` as-is. It MUST NOT introduce
  a build step, a bundler, or a generated asset, since the pipeline has no build stage and the
  deploy is a straight file mirror.
- **DC-003**: All new files MUST live under `public/`, which is what the deploy trigger watches and
  what the mirror copies. Work landing outside it ships nothing.
- **DC-004**: The larger forecast payload carries **no hosting cost**. The browser calls the
  forecast provider directly, so that response never transits the CDN or the bucket; and the number
  of provider calls is unchanged by FR-014. Measured 2026-08-03: the response grows from about
  1.5 KB to about 11 KB. That is 7× more, and still small enough in absolute terms that neither
  visitor bandwidth nor browser storage is a real constraint.
- **DC-005**: **Known limitation, accepted.** The forecast source labels hourly times using a single
  fixed UTC offset per response rather than true wall-clock time, so for a few days after each
  clock change the hour labels can be one hour off. Correcting it would mean doing timezone
  arithmetic the rest of the page deliberately avoids, for a twice-yearly cosmetic error. The
  existing daily sunrise and sunset values already carry the same limitation.

## Out of Scope

- Sub-hourly granularity (15-minute or minutely forecasts).
- Any hourly value beyond the nine listed in FR-007 (for example pressure, visibility, cloud cover,
  dew point, or air quality).
- Charts, graphs, sparklines, or animated visualisations of the hourly progression.
- Comparing the hourly timelines of two or more days side by side.
- Changes to the 7-day forecast bar or to the daily detail table's contents, layout, or behaviour.
- Persisting the chosen hour across reloads, deep-linking to a specific hour, or browser
  back/forward navigation between hours.
- Notifications or alerts based on hourly conditions (for example "rain starts in 2 hours").
- Location search or any location other than Tata, Hungary.
- Changes to the hosting stack or the deploy pipeline. The Terraform in `infra/` and the deploy
  workflow are expected to need no change at all for this feature (see Deployment Constraints); if
  planning concludes otherwise, that is a signal the approach has drifted rather than a licence to
  edit infrastructure.
- Multi-language support.
