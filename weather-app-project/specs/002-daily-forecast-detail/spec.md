# Feature Specification: Selected-Day Detailed Forecast

**Feature Branch**: `001-tata-weather-forecast`

**Created**: 2026-07-31

**Status**: Draft

**Input**: User description: "I would like to extend the application with daily detailed weather expectation. User could select one of each day of the folowing 7 day forcast, a table under the 7 days forcast bar would show the selected day detailed forcast."

## Clarifications

### Session 2026-07-31

- Q: Should the table show extra all-day numbers, or an hour-by-hour timeline of the selected day? → A: Extra daily numbers only (option A); hourly timeline stays out of scope for this iteration.
- Q: Are FR-007's nine values the exact table contents, or only a minimum? → A: Exactly those nine and no others; a tenth value requires a spec change.
- Q: On a phone, should selecting an off-screen day move the detail table into view automatically? → A: Yes — scroll it into view smoothly, instantly when reduced motion is requested; table position stays below the bar on all screen sizes.
- Q: Should a day with no forecast data still be selectable, or be disabled? → A: Selectable on equal terms, showing a "not available" message; never inert or skipped by keyboard.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the fuller picture for one day (Priority: P1)

A visitor looking at the 7-day forecast wants more than a condition and a high/low — they want to
know whether to expect rain, how windy it will be, how warm it will actually feel, and when the sun
rises and sets. A table beneath the forecast bar shows exactly that for the current day, present
the moment the page loads.

**Why this priority**: This is the entire purpose of the feature. Delivered alone — with only the
current day inspectable — it already answers the questions the 7-day bar cannot. Choosing *other*
days is User Story 2; this story stands without it.

**Independent Test**: Open the page and confirm a detail table for the current day is already
present below the forecast bar, correctly labelled with the day it describes and carrying that
day's extended weather values — with no clicking, tapping, or keyboard input at all.

**Acceptance Scenarios**:

1. **Given** a visitor opens the site, **When** the forecast finishes loading, **Then** a detail
   table for the current day is already shown below the forecast bar, so the feature is
   discoverable without a first click.
2. **Given** a day's detail table is shown, **When** the visitor reads it, **Then** the table
   states which day it describes (weekday and date) so it cannot be confused with another day.
3. **Given** a detail table is shown, **When** the visitor reads any value, **Then** each value
   carries a plain-language label and its unit.
4. **Given** a detail table is shown, **When** the visitor looks at the forecast bar, **Then** all
   seven days remain visible and in their original order.

---

### User Story 2 - Switch between days and compare (Priority: P2)

The visitor moves through the week — checking Saturday, then Sunday, then Wednesday — deciding
which day suits an outdoor plan. Each selection updates the table immediately, and the forecast
bar always makes it obvious which day is currently being detailed.

**Why this priority**: Selection across all seven days is what makes the feature a planning tool
rather than a single-day readout, but a working detail table (P1) must exist before switching
between them has value.

**Independent Test**: Select each of the seven days in turn and confirm the table content changes
to match the chosen day every time, and that the forecast bar visibly marks the chosen day.

**Acceptance Scenarios**:

1. **Given** the 7-day forecast is displayed, **When** the visitor selects a day, **Then** the
   detail table below the forecast bar shows extended weather values for exactly that day.
2. **Given** a day is selected, **When** the visitor selects a different day, **Then** the table
   is replaced with the newly selected day's values and no values from the previous day remain.
3. **Given** a day is selected, **When** the visitor looks at the forecast bar, **Then** the
   selected day is visually distinguished from the other six days.
4. **Given** the visitor selects a day, **When** the table updates, **Then** the update happens
   without a page reload and without a visible waiting or loading state.
5. **Given** a day is already selected, **When** the visitor selects that same day again,
   **Then** the table continues to show that day's detail and the selection remains in place.

---

### User Story 3 - Reach the detail without a mouse, and on a phone (Priority: P3)

A visitor using a keyboard, a screen reader, or a narrow phone screen can select days and read the
detail table just as effectively as a desktop visitor with a mouse.

**Why this priority**: Interactivity introduces access barriers that the previous read-only page
did not have; the concept must work first, but shipping an interaction only usable by mouse on a
wide screen would be a regression.

**Independent Test**: Using only a keyboard, move focus through the seven days, select one, and
confirm the table updates and a screen reader announces both the selection and the newly shown
detail. Repeat at a 320-pixel-wide screen.

**Acceptance Scenarios**:

1. **Given** a keyboard-only visitor, **When** they move focus through the page, **Then** each of
   the seven days is reachable and its focus position is clearly visible.
2. **Given** a day has keyboard focus, **When** the visitor activates it, **Then** that day is
   selected and its detail table is shown.
3. **Given** a screen-reader user selects a day, **When** the table updates, **Then** the change
   is announced, and the table's values are readable as labelled label/value pairs.
4. **Given** a visitor on a 320-pixel-wide screen, **When** they select a day, **Then** the detail
   table is fully readable with no horizontal page scrolling.
5. **Given** a visitor on a phone where the seven days stack vertically, **When** they select a day
   whose detail table is off-screen, **Then** the table is brought into view without further
   action from them.
6. **Given** a visitor who has requested reduced motion, **When** the table is brought into view,
   **Then** it moves instantly rather than animating.

---

### Edge Cases

- **Selecting an unavailable day**: When a day in the bar has no forecast data (a placeholder day),
  selecting it shows a clear "detail not available for this day" message in the table area rather
  than an empty table, zeros, or invented values.
- **Missing individual values**: When the forecast source supplies some but not all detail values
  for a day, the available values are shown and each missing value is visibly marked as
  unavailable rather than silently omitted or shown as zero.
- **Forecast fails to load**: When the 7-day forecast itself cannot be retrieved, no day is
  selectable and no detail table is shown — the existing unavailable-forecast message stands alone.
- **Selection survives a data refresh**: When the underlying forecast data is refreshed while the
  page is open, the visitor's chosen day stays selected and its values update in place.
- **Day rolls over**: When the forecast set shifts because the calendar day has advanced, the
  selection falls back to the current day rather than pointing at a day no longer in the set.
- **Extreme or zero values**: Zero precipitation, calm wind, and sub-zero feels-like temperatures
  render as meaningful values, not as blanks or missing-data markers.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST allow the visitor to select any one of the 7 displayed days from the
  forecast bar.
- **FR-002**: System MUST show a detail table positioned directly below the 7-day forecast bar,
  presenting extended weather expectations for the currently selected day.
- **FR-003**: System MUST allow exactly one day to be selected at a time.
- **FR-004**: System MUST pre-select the current day when the forecast first loads, so a detail
  table is visible without any visitor interaction.
- **FR-005**: System MUST visually distinguish the selected day within the forecast bar from the
  six unselected days.
- **FR-006**: System MUST label the detail table with the weekday and date of the day it describes.
- **FR-007**: System MUST include, for the selected day, exactly these nine values and no others:
  feels-like high temperature, feels-like low temperature, chance of precipitation, expected
  precipitation amount, maximum wind speed, dominant wind direction, maximum UV index, sunrise
  time, and sunset time. Adding a tenth value requires a spec change.
- **FR-008**: System MUST present every detail value with a plain-language label and an explicit
  unit, in metric units consistent with the existing Celsius forecast.
- **FR-009**: System MUST update the detail table in place when a different day is selected,
  without a page reload.
- **FR-010**: System MUST NOT require any additional weather-data request when the visitor changes
  the selected day; all detail data for all 7 days MUST be available from the same retrieval that
  populates the forecast bar.
- **FR-011**: System MUST keep days without forecast data selectable on equal terms with any other
  day, and MUST show a clear "not available" message in the table area when such a day is
  selected, reachable identically by pointer, keyboard, and screen reader. System MUST NOT display
  fabricated or placeholder values, and MUST NOT make these days inert or unreachable.
- **FR-012**: System MUST mark any individual detail value that the data source did not supply as
  unavailable, rather than omitting the row or substituting a default value.
- **FR-013**: System MUST make every day in the forecast bar selectable by keyboard alone, with a
  clearly visible focus indicator.
- **FR-014**: System MUST convey the current selection and announce detail-table changes to
  assistive technologies.
- **FR-015**: System MUST retain the visitor's selected day when the forecast data is refreshed
  while the page remains open, falling back to the current day if that day is no longer present.
- **FR-016**: System MUST render the detail table legibly with no horizontal page scrolling across
  phone, tablet, and desktop widths.
- **FR-017**: System MUST present the detail table in the same retro pixel-art visual language as
  the rest of the page, including its labels, values, selected-day indication, and not-available
  message.
- **FR-018**: System MUST present all detail-table text in English.
- **FR-019**: System MUST keep all 7 days of the forecast bar visible and usable when a detail
  table is shown; showing detail MUST NOT collapse, hide, or reorder the bar.
- **FR-020**: System MUST bring the detail table into view when a day is selected and the table is
  not already visible, so the selection always produces a visible result. The movement MUST be
  animated smoothly by default and MUST be instant instead when the visitor has requested reduced
  motion.

### Visual Style

- **VS-001**: The selected-day indication MUST be expressed in the established pixel-art idiom
  (for example a chunky border, inverted palette block, or pixel marker) rather than a smooth or
  modern-styled highlight.
- **VS-002**: The detail table MUST use the existing limited retro colour palette and pixel or
  monospace typeface, with no smoothing or gradients introduced.
- **VS-003**: The selected-day indication MUST be distinguishable by more than colour alone, so it
  remains perceivable to colour-blind visitors.
- **VS-004**: Detail labels and values MUST remain readable against the styled background;
  decoration MUST NOT reduce legibility.

### Key Entities

- **Daily Detail**: The extended set of expected weather values for one day. Attributes: feels-like
  high and low temperature, chance of precipitation, expected precipitation amount, maximum wind
  speed, dominant wind direction, maximum UV index, sunrise time, sunset time, and an availability
  marker per value.
- **Day Selection**: Which one of the 7 days the visitor is currently inspecting. Exactly one day
  is selected at any time while forecast data is present.
- **Daily Forecast** *(existing, extended)*: A day in the forecast bar, now additionally carrying
  its Daily Detail and its selectable/selected state.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time visitor can view detailed expectations for a specific day of their
  choice within 15 seconds of the page loading, using at most one interaction.
- **SC-002**: Switching the selected day feels instantaneous — the detail table shows the new day's
  values within 100 milliseconds, with no perceptible loading state, on all supported screen sizes.
- **SC-003**: The feature adds no recurring data cost: a session in which all 7 days are selected
  at least once consumes no more weather-data requests than a session with no selections at all.
- **SC-004**: The detail table always names the weekday and date of the day it describes, and that
  label matches the day marked as selected in the forecast bar for 100% of selections across all
  7 days.
- **SC-005**: The complete detail table is readable with no horizontal page scrolling at screen
  widths from 320 pixels through 1920 pixels.
- **SC-006**: A keyboard-only visitor can reach and select all 7 days and read the resulting detail
  table with no pointer device, and a screen reader announces both the selected day and the
  updated detail.
- **SC-007**: When a selected day has no data, 100% of visitors see an explicit unavailable message
  and zero visitors see blank, zeroed, or fabricated detail values.

## Assumptions

- **"Detailed forecast" means additional daily metrics, not an hourly breakdown** (confirmed
  2026-07-31, see Clarifications). The table shows a set of extended day-level values (feels-like,
  precipitation, wind, UV, sunrise/sunset) for the selected day. An hour-by-hour timeline for the
  selected day is a materially larger scope and is deferred to a later iteration per the
  constitution's minimal-viable-first principle.
- The table is laid out as labelled rows of label/value pairs for the one selected day, rather than
  a grid comparing several days side by side.
- The current day is pre-selected on load, so the table is never absent while forecast data exists;
  there is no "nothing selected" state.
- The selected day is not remembered across page reloads or between visits; every fresh load starts
  on the current day. No new stored preference is introduced.
- The detail values are retrieved in the same request that already populates the 7-day forecast, so
  the feature adds no recurring data-provider cost — consistent with the constitution's
  cost-conscious principle.
- The existing weather data provider covers all listed detail values for Tata at daily granularity.
  Any listed value the provider cannot supply is shown as unavailable rather than causing the
  feature to fail.
- Units follow the existing conventions: Celsius for temperature, millimetres for precipitation,
  kilometres per hour for wind, percentages for precipitation chance, and Tata local time for
  sunrise and sunset.
- Wind direction is conveyed as a compass label (e.g. "NW") rather than in degrees.
- The feature extends the existing single page; no new page, route, modal, or navigation is added.
- Visitors remain anonymous, with no accounts, tracking, or analytics introduced by this feature.

## Out of Scope

- Hourly or sub-daily forecast breakdowns for the selected day.
- Side-by-side comparison of the detail values of two or more days.
- Any new weather metric beyond those listed in FR-007 (for example air quality, pollen, pressure,
  visibility, moon phase, or historical averages).
- Persisting the selected day across reloads, deep-linking to a specific day, or browser
  back/forward navigation between days.
- Charts, graphs, or animated visualisations of the detail values.
- Location search or any location other than Tata, Hungary.
- Cloud infrastructure, hosting configuration, and deployment pipelines (per the project
  constitution, this repository covers application code only).
- Multi-language support.
