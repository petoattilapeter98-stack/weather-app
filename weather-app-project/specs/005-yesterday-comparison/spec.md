# Feature Specification: Yesterday Comparison

**Feature Branch**: `005-yesterday-comparison`

**Created**: 2026-08-05

**Status**: Draft

**Input**: User description: "Add a line to the current-conditions panel telling the visitor how right now compares to the same time yesterday, in plain language — for example '3° colder than yesterday' — so someone glancing at the page can calibrate against a day they actually remember rather than against an abstract number. This compares two measurements, not a measurement against a forecast, and the panel must keep its existing distinction between what was observed and what is predicted. Behaviour to cover: a clearly warmer day, a clearly colder day, and a day close enough to yesterday that the honest statement is 'about the same' — the threshold for 'about the same' should be set so the line never claims a difference the reading is not precise enough to support. When yesterday's reading is missing or unusable, the line is simply absent: the panel renders as it does today, with no error text, no placeholder, and no empty gap. Constraint: this must not increase the number of external weather requests the page makes, which is currently one per page load."

## Clarifications

### Session 2026-08-05

Five questions were open at specification time. Each was resolved by decision rather than by asking, and
each is recorded here with its reasoning, so a later reader can see what was chosen and reopen it
deliberately rather than by accident.

- Q: Feature 004's FR-002 states the panel shows "exactly these eight values and no others" and that a
  ninth requires a spec change. Does this line break that? → A: **It is not a ninth value, and this spec
  amends FR-002 anyway.** The line is a derived statement *about* a value the panel already carries — the
  current temperature — not a new measurement of the world. Reasoning around a deliberately strict clause
  is exactly how such clauses rot, so rather than rely on that distinction, this spec amends 004's FR-002
  in the open: the panel carries eight values and at most one comparison statement derived from the first
  of them. The count of measured values is unchanged, and the bar for a ninth stays where 004 put it.
- Q: Feature 004 placed "trend arrows, or 'rising / falling' indicators" out of scope. Is this that thing
  under another name? → A: **No, and the boundary is worth stating.** That exclusion kept ornament out of
  the panel — glyphs that gesture at a direction without saying over what interval, against what baseline.
  This is the opposite: a full sentence naming its baseline ("yesterday") and its magnitude ("3°"), in the
  page's own voice. The exclusion on wordless direction indicators still stands, and this feature does not
  introduce one.
- Q: Is yesterday's reading genuinely a measurement, or is it model output the source happens to serve for
  a past date? → A: **Treated as a past reading of the same kind the panel already shows, but planning MUST
  verify this and the wording MUST NOT outrun what is verified.** The whole value of this line rests on
  comparing like with like; if what comes back for yesterday is the same model's hindcast rather than an
  observation, then the line compares a measurement against a model and the page would be making a subtly
  false claim — precisely the failure feature 004 exists to prevent. See DC-005. If verification shows the
  past values are model-derived, the response is to soften the line's wording to what is true, not to drop
  the feature and not to leave the wording as-is.

  *Resolved 2026-08-05 during planning: they are **model-derived**.* Four models return four different
  temperatures for the same past hour — 38.7 °C to 39.8 °C — which a measurement could not do. FR-020
  therefore applies: the line says nothing about provenance. The comparison itself survives, and on
  stronger ground than expected, because the *current* values turn out to be model-derived too (same test,
  38.6 °C to 39.8 °C for one instant). Both sides come from one model in one response, so their difference
  is a coherent quantity rather than the gap between an instrument and a model. See `research.md` R2 and R3
  — and note that R3 leaves feature 004's "observed conditions" framing needing a look, which is out of
  scope here and deliberately not acted on.
- Q: What difference is small enough to be "about the same"? → A: **A difference that rounds to zero whole
  degrees.** The panel already presents temperature in whole degrees, so a 0.4° difference is invisible to
  the visitor in the numbers they can see; stating it as a difference would have the page claim a precision
  its own display does not show. Rounding to zero is also the only threshold that cannot produce the absurd
  case of the line announcing a difference while both temperatures render identically.
- Q: "The same time yesterday" — the same clock time, or the same offset from now? → A: **The same clock
  time in Tata, matched to the hour nearest the current observation's own timestamp.** A visitor calibrating
  against a remembered day remembers a time of day, not an elapsed interval. Anchoring on the observation's
  own timestamp rather than on the visitor's clock keeps the comparison correct for someone reading Tata's
  weather from another timezone, and matches how 004 already derives the panel's stamp.

  *Amended 2026-08-05 during planning; was "the hour nearest", now "the hour containing".* The nearest-hour
  rule is wrong at one end of the day. An observation at 23:45 rounds to 00:00, and 00:00 minus a day is
  **today** — so the line would name a record dated today while saying "yesterday", for fifteen minutes out
  of every hour at the day boundary. Flooring to the containing hour always lands on the previous calendar
  day. It costs at most 59 minutes of temporal precision against nearest-hour's 30, and buys a label that
  is always true, which is the trade this page makes everywhere else. See `research.md` R5, which works the
  difference through on live data: the two rules produced two different sentences from the same instant.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Calibrate against a day you actually remember (Priority: P1)

Someone in Tata reads that it is 14° and has to decide what to wear. Fourteen degrees is an abstraction;
yesterday is not. They were outside yesterday, they remember what they wore, and they remember whether it
was comfortable. A line under the current temperature saying it is 3° colder than at this time yesterday
converts an abstract number into the one reference point they already hold, and does it before they have
clicked anything.

**Why this priority**: This is the feature. It stands alone: with nothing else built, a visitor gains a
frame of reference for the number the panel already shows, at no interaction cost and no extra data cost.

**Independent Test**: Load the page on a day whose temperature differs from yesterday's and confirm that,
without scrolling or clicking, the panel states how the present temperature compares with the same time
yesterday, in words.

**Acceptance Scenarios**:

1. **Given** a visitor loads the page and yesterday's reading for the matching time is available, **When**
   the panel is shown, **Then** it carries a plain-language line comparing the current temperature with
   that reading, visible without any interaction.
2. **Given** it is warmer now than at the matching time yesterday by a difference of at least one whole
   degree, **When** the line is shown, **Then** it names the difference in whole degrees and states that it
   is warmer.
3. **Given** it is colder now than at the matching time yesterday by a difference of at least one whole
   degree, **When** the line is shown, **Then** it names the difference in whole degrees and states that it
   is colder.
4. **Given** the line is shown, **When** the visitor reads it, **Then** it is clear that the comparison is
   against the same time of day yesterday, not against yesterday's high, low, or overall character.
5. **Given** the line is shown, **When** the visitor takes in the panel, **Then** the current temperature
   remains the single most prominent element and the line reads as subordinate to it.

---

### User Story 2 - Never be told a difference that is not there (Priority: P2)

The page's existing promise is that it does not present a claim it cannot support. A comparison line can
break that promise in two ways: by announcing a difference too small for the displayed numbers to show, and
by inventing a comparison when yesterday's reading never arrived. Neither is acceptable, and the second is
the more likely.

**Why this priority**: Without it the line is capable of lying, which is worse than not having a line. It
needs P1 to exist before there is anything to constrain, and it is what makes P1 safe to ship.

**Independent Test**: Force yesterday's reading to be absent and confirm the panel renders exactly as it
does today, with no line, no placeholder, no dash, and no gap where the line would have been.

**Acceptance Scenarios**:

1. **Given** yesterday's reading for the matching time is missing or unusable, **When** the panel is shown,
   **Then** no comparison line appears and the panel is otherwise identical to how it renders today.
2. **Given** yesterday's reading is missing, **When** the panel is shown, **Then** no error text, no
   placeholder, no unavailable marker, and no reserved empty space appears in place of the line.
3. **Given** the difference between now and the matching time yesterday rounds to zero whole degrees,
   **When** the line is shown, **Then** it states that conditions are about the same as yesterday and names
   no numeric difference.
4. **Given** the current temperature itself is unavailable and the panel is therefore omitted, **When** the
   page renders, **Then** no comparison line appears anywhere on the page.
5. **Given** a saved copy of the data is being shown, **When** the line is shown, **Then** it compares the
   saved observation against the reading for the matching time relative to that observation, never against
   the moment the page was loaded.

---

### User Story 3 - Read it anywhere, and do not let it crowd the panel (Priority: P3)

A visitor on a 320-pixel phone, using a keyboard or a screen reader, gets the same sentence as anyone else —
and the panel's existing hierarchy, in which one temperature dominates, survives the addition.

**Why this priority**: The panel's established accessibility and narrow-screen behaviour must not regress,
and a full sentence added next to a hero number is exactly the kind of addition that quietly breaks a
layout at the narrowest width.

**Independent Test**: At 320 pixels wide, confirm the line is fully readable with no sideways page scrolling
and that the hero temperature is still uncropped; with a screen reader, confirm the line is announced as
part of the current-conditions panel and reads as a complete statement.

**Acceptance Scenarios**:

1. **Given** a 320-pixel-wide screen, **When** the line is shown, **Then** it is fully readable with no
   horizontal scrolling of the page and no text clipped or truncated.
2. **Given** a 320-pixel-wide screen, **When** the line is shown, **Then** the hero temperature remains
   uncropped and remains the most prominent element of the panel.
3. **Given** a screen-reader user, **When** they reach the panel, **Then** the line is announced within the
   current-conditions panel, as a complete sentence, not as a bare number or an isolated fragment.
4. **Given** a keyboard-only visitor, **When** they tab through the page, **Then** the line introduces no
   new focus stops, because it carries no controls.
5. **Given** any visitor, **When** the line is absent because yesterday's reading was unavailable, **Then**
   the panel's layout at every supported width is exactly what it is today, with no shifted or reflowed
   element.

---

### Edge Cases

- **No data at all for yesterday**: No line. The panel renders exactly as it does today. This is the
  expected state if the source declines the extra day, and it must be indistinguishable from normal
  rendering.
- **Yesterday present, but the matching hour missing**: No line. The system does not substitute a
  neighbouring hour, yesterday's average, or yesterday's high — a comparison against a different time of
  day is a different claim, and a silently different one.
- **Difference rounds to zero**: The "about the same" statement, never a "0° warmer". A stated difference
  of zero is a sentence that contradicts itself.
- **Difference is large**: Rendered in full. A 15° swing is real and is exactly the case the visitor most
  needs told.
- **Sub-zero on either side, or a sign change across the two days**: The difference is a magnitude with a
  direction word; a crossing of zero is not a special case and must not produce a doubled sign or a
  negative difference in the text.
- **The panel itself is absent**: No line, on the same terms. The line is part of the panel and never
  outlives it.
- **Clock change in Hungary**: On the two days a year when the clock shifts, "the same time yesterday" is
  ambiguous by an hour — one local hour occurs twice, another not at all. The system resolves the matching
  hour by the source's own labelling of time rather than by arithmetic on the visitor's clock, and where no
  matching hour exists it shows no line rather than a comparison that is quietly an hour out.
- **Page left open across midnight**: The line does not change on its own. Like the panel's timestamp, it is
  a property of the data and updates only when the page's existing data-loading path runs.
- **Saved copy older than the freshness threshold**: The line is shown alongside the existing not-current
  statement, comparing the saved observation against its own matching time. The panel already discloses that
  the reading is old; the comparison inherits that disclosure rather than repeating it.
- **Yesterday's reading present but implausible** (for example a sentinel value far outside any temperature
  the location experiences): Treated as unusable, producing no line, on the same terms as a missing value.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST show, within the current-conditions panel, a single plain-language line stating how
  the current temperature compares with the temperature at the same time of day on the previous day, visible
  on load with no visitor interaction.
- **FR-002**: System MUST express the comparison in whole degrees with an explicit direction in words —
  warmer or colder — in the same metric units and English conventions the rest of the page already uses.
- **FR-003**: System MUST make clear in the line itself that the baseline is the same time of day yesterday,
  and not yesterday's maximum, minimum, or overall character.
- **FR-004**: System MUST state that conditions are about the same as yesterday, naming no numeric
  difference, whenever the difference between the two readings rounds to zero whole degrees.
- **FR-005**: System MUST omit the line entirely — with no error text, no placeholder, no unavailable marker,
  and no reserved empty space — whenever the previous day's reading for the matching time is missing,
  unusable, or implausible.
- **FR-006**: System MUST omit the line whenever the current-conditions panel itself is omitted. The line has
  no independent existence outside the panel.
- **FR-007**: System MUST select the previous day's reading by taking the hour *containing* the current
  observation's own timestamp, in Tata local time, and stepping back one calendar day, using the source's
  own labelling of time. It MUST NOT derive the matching time from the visitor's clock or timezone, MUST
  NOT round to a nearer hour that would fall on a different calendar day, and MUST NOT substitute a
  different hour, a daily aggregate, or an interpolated value when the matching one is absent.
- **FR-008**: System MUST retrieve the previous day's values in the same single data retrieval that already
  populates the panel, the forecast bar, the daily detail and the hourly strip, from the same source and the
  same host. It MUST NOT add a second request, and MUST NOT retrieve them from any other host (see
  Deployment Constraints, DC-001).
- **FR-009**: System MUST NOT increase the number of weather-data requests a visitor's session makes,
  relative to the same session before this feature.
- **FR-010**: System MUST NOT populate the comparison from forecast data. Both sides of the comparison are
  readings of a moment that has already happened, or the line is not shown.
- **FR-011**: System MUST continue to show the panel's existing eight values, the 7-day bar, the daily detail
  table and the hourly strip with unchanged contents and behaviour. This feature adds one line inside the
  panel and changes nothing else.
- **FR-012**: System MUST continue to present the seven days of the forecast bar as today plus the six
  following days. Retrieving the previous day MUST NOT shift, replace, or renumber any day the page shows,
  and MUST NOT cause any day other than today to be marked as today.
- **FR-013**: System MUST keep the current temperature the most visually prominent element of the panel; the
  line MUST read as subordinate to it and MUST NOT compete with it for attention.
- **FR-014**: System MUST announce the line to assistive technologies as part of the current-conditions
  panel, as a complete statement rather than a bare number or an isolated fragment.
- **FR-015**: System MUST introduce no new keyboard focus stops; the line carries no controls and is not
  interactive.
- **FR-016**: System MUST keep the line fully readable with no horizontal scrolling of the page at screen
  widths from 320 pixels through 1920 pixels, with no text clipped or truncated, and MUST keep the hero
  temperature uncropped at those widths.
- **FR-017**: System MUST present the line in the same retro pixel-art visual language as the rest of the
  page, and MUST present its text in English.
- **FR-018**: System MUST discard any previously saved data copy whose stored shape predates this feature,
  and retrieve fresh data instead, rather than rendering a partial page from it.
- **FR-019**: System MUST NOT refresh the line on a timer or re-request data while the page is open; the line
  updates only when the page's existing data-loading path runs.
- **FR-020**: System MUST NOT describe the previous day's value as a measurement if verification during
  planning (DC-005) establishes that it is model-derived. In that case the line's wording MUST be adjusted
  to remain true, and the adjustment recorded.

### Amendment to Feature 004

- **AM-001**: Feature 004's FR-002 — "MUST show in that panel exactly these eight values and no others" — is
  amended to read: the panel shows exactly those eight values and no others, plus at most one comparison
  statement derived from the current temperature, as specified here. The count of measured values in the
  panel is unchanged at eight, and 004's requirement that a ninth value needs a spec change stands.

### Visual Style

- **VS-001**: The line MUST sit with the current temperature it describes, reading as an annotation of that
  number rather than as a new row in a list of values.
- **VS-002**: The line MUST use the existing limited retro colour palette and pixel typeface, with no
  smoothing, gradients, new colours, or imagery introduced.
- **VS-003**: The line MUST NOT use colour alone to convey warmer versus colder; the direction is carried by
  the words.
- **VS-004**: The line MUST NOT introduce arrows, chevrons, or other wordless direction glyphs, consistent
  with feature 004's exclusion of trend indicators.
- **VS-005**: The line MUST remain readable at 320 pixels wide — wrapping onto more than one line is
  acceptable, overflowing the panel or pushing the hero temperature out of view is not.

### Key Entities

- **Previous-Day Reading**: The temperature at one past moment at the fixed location, used solely as the
  baseline for the comparison. Attributes: the moment it describes and the temperature. It is never
  displayed on its own, and nothing else in the page reads it.
- **Temperature Comparison**: A derived statement, not a stored value. Attributes: a direction (warmer,
  colder, or about the same) and, when the direction is not "about the same", a magnitude in whole degrees.
  It exists only when both a current temperature and a matching previous-day reading exist.
- **Current Conditions** *(existing, extended)*: Gains at most one Temperature Comparison. Current Conditions
  without one is valid and renders the panel as it exists today.
- **Forecast Set** *(existing, unchanged in what it presents)*: Still presents exactly seven days, today
  first. The previous day is carried for the comparison only and is never one of the seven.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor can state whether it is warmer or colder than the same time yesterday within 5
  seconds of the page loading, with zero interactions.
- **SC-002**: The feature adds no recurring data cost: a session that views the panel consumes exactly the
  same number of weather-data requests as the same session did before the feature existed.
- **SC-003**: Zero renderings state a numeric difference while the two temperatures they compare would
  display as the same whole number.
- **SC-004**: When the previous day's matching reading is unavailable, 100% of visitors see the panel exactly
  as it exists today, and zero see an error, a placeholder, a dash, or an empty gap.
- **SC-005**: Zero comparisons are computed against a time of day other than that of the current
  observation's own timestamp.
- **SC-006**: 100% of page loads continue to show seven days beginning with today, and zero show a past day
  in the forecast bar or mark a day other than today as today.
- **SC-007**: The line is fully readable with no horizontal page scrolling at every width from 320 through
  1920 pixels, and the hero temperature remains uncropped at every such width.
- **SC-008**: A screen reader announces the line as a complete statement within the current-conditions panel.
- **SC-009**: Adding the line introduces zero new keyboard focus stops on the page.
- **SC-010**: Zero values on either side of the comparison originate from forecast data.

## Assumptions

- **"About the same" means a difference that rounds to zero whole degrees**, matching the whole-degree
  precision the panel already displays. Any threshold above that would suppress differences the visitor can
  see in the numbers; any below it would announce differences they cannot.
- **The baseline is the matching hour of the previous day**, selected against the current observation's own
  timestamp in Tata local time — consistent with how feature 004 derives the panel's stamp, and correct for
  a visitor reading from another timezone.
- **The previous day's values are retrieved in the same request that already populates the rest of the page**,
  so the payload grows but the request count does not — consistent with the constitution's cost-conscious
  principle, and with the same choice made in features 002, 003 and 004.
- **Only temperature is compared.** Not feels-like, wind, humidity, precipitation, or condition. One sentence
  answering the one question a visitor asks of a temperature is the whole feature.
- **The comparison is stated once**, in the panel, and nowhere else. The daily detail table and the hourly
  strip gain nothing.
- **Units and conventions are unchanged**: Celsius and whole degrees, English, Tata local time — matching
  features 002, 003 and 004 exactly, so no new units or formats are introduced.
- **The line is not interactive.** No control, no toggle, no tooltip, no expandable detail.
- **The page's existing saved copy is discarded on upgrade** rather than migrated, matching how every previous
  shape change in this project has been handled: the discarded copy costs one retrieval to replace.
- **The previous day is carried for comparison only.** It is never shown as a day of the forecast, never
  selectable, and never counted among the seven.
- **The feature extends the existing single page**; no new page, route, modal, or navigation is added.
- **Visitors remain anonymous**, with no accounts, stored preferences, tracking, or analytics introduced by
  this feature.

## Deployment Constraints

The site is already live: `public/` is mirrored to a private S3 bucket and served through CloudFront on a
custom domain, deployed by a GitHub Actions workflow on every push to `main` that touches
`weather-app-project/public/`. Terraform for that stack lives in `infra/`. Five consequences bear on this
feature, and none of them require an infrastructure change:

- **DC-001**: The delivered site enforces a content-security policy whose only permitted outbound destination
  is the single forecast host the page already calls. The previous day's values MUST therefore come from that
  same host (FR-008). The local dev server applies no such policy, so an implementation pointed at a different
  host would work perfectly in development and fail silently in production.
- **DC-002**: The feature MUST remain deployable by copying `public/` as-is. It MUST NOT introduce a build
  step, a bundler, or a generated asset.
- **DC-003**: All new files MUST live under `public/`, which is what the deploy trigger watches and what the
  mirror copies. Work landing outside it ships nothing.
- **DC-004**: The larger payload carries no hosting cost: the browser calls the forecast provider directly, so
  that response never transits the CDN or the bucket, and FR-009 holds the request count flat. One additional
  day of values is expected to add a small fraction of a response already measured at about 11 KB.
- **DC-005**: **Verification required during planning, not a licence to change scope.** Two things MUST be
  verified against the live source before implementation, because the feature's honesty depends on the first
  and its correctness on the second. First, whether the previous day's values are observations or the pinned
  model's hindcast — FR-020 governs the response either way, and the answer MUST be recorded in `research.md`
  whichever it is. Second, how requesting a previous day changes the shape of what comes back: the page
  presents a fixed seven-day window beginning with today (FR-012), and a payload that now begins a day
  earlier is the obvious way for that window to slip by one. Issuing a second request to sidestep either
  problem is out of bounds — that would break FR-008 and FR-009, and is a signal the approach has drifted
  rather than a permitted escape.

## Out of Scope

- Comparing anything other than temperature — feels-like, wind, humidity, precipitation, condition, or an
  overall "nicer than yesterday" judgement.
- Comparing against any baseline other than the previous day at the matching time: no last week, no seasonal
  normal, no record for the date, no yesterday's high or low.
- Showing yesterday's temperature as a value in its own right, anywhere on the page.
- Adding the previous day to the forecast bar, the daily detail table, or the hourly strip, or making it
  selectable.
- Trend arrows, chevrons, sparklines, charts, or any wordless direction indicator — 004's exclusion stands.
- A comparison line on the daily detail table or the hourly strip.
- Historical data beyond the single previous day needed for this comparison.
- Auto-refreshing the line on a timer, polling, or any background update while the page is open.
- Notifications or alerts based on the comparison.
- Location search or any location other than Tata, Hungary.
- Changes to the hosting stack or the deploy pipeline. The Terraform in `infra/` and the deploy workflow are
  expected to need no change at all for this feature (see Deployment Constraints); if planning concludes
  otherwise, that is a signal the approach has drifted rather than a licence to edit infrastructure.
- Multi-language support.
