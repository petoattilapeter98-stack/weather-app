/**
 * DOM rendering for the three page states.
 *
 * Deliberately logic-free: it renders what it is handed and makes no
 * decisions. That is what makes skipping jsdom tests acceptable — the parts
 * that can actually be wrong live in the pure modules.
 *
 * Every call fully replaces the root's content, so states can never visually
 * overlap. All text is set via textContent, never innerHTML.
 */

import {
  weekdayLabel,
  dateLabel,
  temperatureLabel,
  lastUpdatedLabel,
  percentLabel,
  precipitationLabel,
  windSpeedLabel,
  windDirectionLabel,
  uvIndexLabel,
  clockLabel,
  comparisonLabel,
  NO_VALUE
} from './format.js';
import { spriteForCurrent, isObservationStale, temperatureComparison } from './current.js';
import {
  DEFAULT_PLACE,
  locationLabel,
  localTimeLabel,
  pageTitle,
  pageDescription,
  matchLabel
} from './place.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Screen-reader-only label, so temperatures are not read as bare numbers. */
function srOnly(text) {
  return el('span', 'sr-only', text);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The skip link's destination, and the hour panel's id (FR-018a). */
const HOUR_PANEL_ID = 'hour-detail';

/** Names the current-conditions panel to assistive technology (004 FR-016). */
const CURRENT_HEADING_ID = 'current-heading';

/**
 * A weather sprite, referencing an inline <symbol> from index.html.
 *
 * Decorative: the condition is always present as adjacent text, so announcing
 * the sprite too would just repeat it.
 */
function sprite(spriteId) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'sprite');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#${spriteId}`);
  svg.append(use);

  return svg;
}

function setState(rootEl, state, busy) {
  rootEl.dataset.state = state;
  rootEl.setAttribute('aria-busy', String(busy));
}

/**
 * One day of the bar, as a real <button>.
 *
 * A button rather than an ARIA tablist: native buttons are keyboard-operable
 * and focusable with no roving-tabindex machinery, which is all FR-013 asks
 * for (research R3).
 *
 * Days with no forecast stay ordinary enabled buttons. Marking them `disabled`
 * would take them out of the tab order and leave a keyboard or screen-reader
 * visitor with no way to find out why that day does nothing — FR-011 requires
 * they reach the explanation on the same terms as everyone else.
 */
function renderDay(day) {
  const item = el('li', 'day-slot');

  const button = el('button', 'day');
  button.type = 'button';
  button.dataset.date = day.date;
  if (day.isToday) button.classList.add('day--today');
  if (!day.isAvailable) button.classList.add('day--empty');

  const header = el('div', 'day__header');
  header.append(
    el('p', 'day__weekday', day.isToday ? 'Today' : weekdayLabel(day.date)),
    el('p', 'day__date', dateLabel(day.date))
  );
  button.append(header);

  const art = el('div', 'day__art');
  art.append(sprite(day.condition.spriteId));
  button.append(art);

  button.append(
    el('p', 'day__condition', day.isAvailable ? day.condition.label : 'No data')
  );

  const temps = el('p', 'day__temps');
  const max = el('span', 'day__temp day__temp--max');
  max.append(srOnly('High '), document.createTextNode(temperatureLabel(day.tempMax)));
  const min = el('span', 'day__temp day__temp--min');
  min.append(srOnly('Low '), document.createTextNode(temperatureLabel(day.tempMin)));
  temps.append(max, min);
  button.append(temps);

  // Names the action rather than restating the card, which the button's own
  // text already announces.
  button.append(srOnly('Show detailed forecast'));

  item.append(button);
  return item;
}

/**
 * The loading indication (FR-010). Shown immediately so the page is never
 * blank while the forecast is in flight.
 */
export function renderLoading(rootEl) {
  rootEl.replaceChildren();
  setState(rootEl, 'loading', true);

  const panel = el('div', 'panel panel--loading');
  panel.append(
    el('p', 'panel__art', '· · ·'),
    el('p', 'panel__message', 'Reading the sky…')
  );
  rootEl.append(panel);
}

/**
 * The nine FR-007 values, in the order the spec fixes them.
 *
 * A closed list: FR-007 is exact, so adding a tenth row here is a spec change,
 * not an implementation detail. Each formatter is total and yields NO_VALUE for
 * a null, which is how FR-012 keeps a missing value visible as a labelled row
 * rather than dropping it.
 */
const DETAIL_ROWS = [
  ['Feels like high', (d) => temperatureLabel(d.apparentMax)],
  ['Feels like low', (d) => temperatureLabel(d.apparentMin)],
  ['Chance of rain', (d) => percentLabel(d.precipChance)],
  ['Rainfall', (d) => precipitationLabel(d.precipAmount)],
  ['Max wind', (d) => windSpeedLabel(d.windSpeedMax)],
  ['Wind from', (d) => windDirectionLabel(d.windDirection)],
  ['UV index', (d) => uvIndexLabel(d.uvIndexMax)],
  ['Sunrise', (d) => clockLabel(d.sunrise)],
  ['Sunset', (d) => clockLabel(d.sunset)]
];

/**
 * Move the selected state onto the day whose date matches, and off every other.
 *
 * Sets attributes on existing controls and nothing else. Replacing a control
 * here would drop keyboard focus the instant the visitor activated it, which
 * is the regression research R2 exists to prevent (FR-003, FR-005, FR-013).
 *
 * A no-op when there is no bar or the bar has no day controls.
 */
function markSelected(barEl, date) {
  if (!barEl) return;

  // Scoped to buttons on purpose: the detail region records its own date too,
  // and an unscoped [data-date] would mark the table itself as a selected day.
  for (const control of barEl.querySelectorAll('button[data-date]')) {
    const isSelected = control.dataset.date === date;
    control.classList.toggle('day--selected', isSelected);
    if (isSelected) {
      control.setAttribute('aria-current', 'true');
    } else {
      control.removeAttribute('aria-current');
    }
  }
}

/** "Today, Fri 31 Jul" or "Sun 2 Aug" — weekday and date, always (FR-006). */
function dayHeading(day) {
  const weekday = weekdayLabel(day.date);
  const date = dateLabel(day.date);
  return day.isToday ? `Today, ${weekday} ${date}` : `${weekday} ${date}`;
}

/**
 * The seven-day forecast (FR-001, FR-003), an empty detail region below it
 * (FR-002), the freshness stamp (FR-013), and the staleness notice when cached
 * data is standing in for a failed fetch.
 *
 * Called once per data load, never on selection: rebuilding the bar would
 * destroy the day control the visitor just activated and drop keyboard focus
 * to the body (research R2).
 *
 * @returns {{currentEl: HTMLElement, detailEl: HTMLElement, hoursEl: HTMLElement,
 *   hourDetailEl: HTMLElement}} the four regions the other renderers write into
 */
/*
 * A note on the deferred `aria-live` flags, for 006 (research R10).
 *
 * `renderDetail` and `renderHourDetail` arm `aria-live` only *after* their
 * region first holds content, guarded by a `dataset.live` flag, so a render the
 * visitor did not ask for is not read aloud. A city switch re-runs this whole
 * function, and the worry was that those flags would still be `'on'` from the
 * visitor's earlier clicks — making both regions announce at once, on top of
 * FR-019a's focus move: three overlapping announcements for anyone who had
 * clicked a day before searching.
 *
 * It does not happen, and the reason is the `replaceChildren` below. Every
 * region is a *new element* on every load, so the flags are absent by
 * construction and both renderers take their first-render path again.
 *
 * That is a property of this function, not a coincidence — so if it is ever
 * changed to reuse regions rather than rebuild them, the flags must be cleared
 * explicitly or the defect appears, silently, for screen-reader users only.
 */
export function renderForecast(rootEl, forecastSet, { isStale = false } = {}) {
  rootEl.replaceChildren();
  setState(rootEl, 'ready', false);

  if (isStale) {
    rootEl.append(
      el(
        'p',
        'notice',
        "Showing a saved forecast — we couldn't reach the weather service."
      )
    );
  }

  // The current-conditions panel sits above the bar (004 FR-001) but below the
  // saved-copy notice, which is a statement about the whole page rather than
  // about the panel. The masthead lives outside this root, so "between the
  // masthead and the bar" resolves to here (004 data-model §7).
  const current = el('section', 'current');
  // The focus destination after a city is chosen (006 FR-019a). Focusable only
  // programmatically, never a tab stop — the same device the hour panel already
  // uses as a skip-link target, which is what keeps 004's FR-017 intact.
  current.tabIndex = -1;
  // Names the region even when the panel is empty, because a place with no
  // current-conditions data still has to announce *which* place was loaded.
  // `renderCurrent` overrides this with aria-labelledby when it has a heading.
  current.setAttribute('aria-label', `Weather for ${forecastSet.place?.name ?? 'this place'}`);
  rootEl.append(current);

  const list = el('ul', 'forecast');
  for (const day of forecastSet.days) {
    list.append(renderDay(day));
  }
  rootEl.append(list);

  // DOM order is fixed: notice -> current panel -> bar -> daily detail -> skip
  // link -> hourly strip -> hour panel -> freshness. The daily detail sits
  // directly after the bar (002 FR-002), the strip directly after it
  // (003 FR-001), and the freshness stamp stays the last thing on the page.
  const detail = el('section', 'detail');
  detail.dataset.detailRegion = '';
  rootEl.append(detail);

  // A real anchor, so it needs no JavaScript and works with browser
  // find-and-jump. It is the agreed substitute for roving-tabindex arrow-key
  // navigation: every tile stays an ordinary Tab stop, and anyone uninterested
  // in the hours escapes all of them in one activation (FR-018a, research R9).
  const skip = el('a', 'skip-link', 'Skip the hourly forecast');
  skip.href = `#${HOUR_PANEL_ID}`;
  rootEl.append(skip);

  const hours = el('section', 'hours-region');
  hours.dataset.hoursRegion = '';
  rootEl.append(hours);

  const hourDetail = el('section', 'hour-detail');
  hourDetail.id = HOUR_PANEL_ID;
  // Focusable only as a skip-link destination, never in the tab order itself.
  hourDetail.tabIndex = -1;
  rootEl.append(hourDetail);

  rootEl.append(
    el('p', 'freshness', lastUpdatedLabel(forecastSet.fetchedAt, Date.now()))
  );

  return {
    currentEl: current,
    detailEl: detail,
    hoursEl: hours,
    hourDetailEl: hourDetail
  };
}

/**
 * The five supporting values of the panel, in the order FR-002 fixes them.
 *
 * A closed list, like DETAIL_ROWS and HOUR_ROWS above: FR-002 names exactly
 * eight values — these five plus the hero temperature, the sprite and the
 * condition — so adding a sixth row here is a spec change, not an
 * implementation detail.
 *
 * Every formatter already existed. The panel shows the same quantities in the
 * same units the rest of the page does, so `format.js` needed no change at all
 * (004 research R7), and the 0-versus-null discipline comes along with them.
 *
 * Note what is absent: chance of rain. A probability is a forecast quantity,
 * and this panel is labelled as observed conditions (FR-013, research R4).
 */
const CURRENT_ROWS = [
  ['Feels like', (c) => temperatureLabel(c.apparent)],
  ['Wind', (c) => windSpeedLabel(c.windSpeed)],
  ['Wind from', (c) => windDirectionLabel(c.windDirection)],
  ['Precipitation', (c) => precipitationLabel(c.precipitation)],
  ['Humidity', (c) => percentLabel(c.humidity)]
];

/**
 * Replace the panel with the current observed conditions, or clear it.
 *
 * The panel is omitted entirely — leaving the page exactly as it stood before
 * this feature — when there is no reading at all, or when the reading has no
 * temperature (FR-010). The temperature is the dividing line because FR-003
 * makes it the headline: a hero-sized "–" is worse than no panel, while a
 * reading with a known temperature and an unavailable humidity still answers
 * the visitor's question. Everything below the headline degrades per-value to
 * NO_VALUE instead (FR-009, research R10).
 *
 * Every value here is an observation or a dash. Nothing is ever filled in from
 * the forecast — which is why this function is handed a CurrentConditions and
 * no days at all (FR-013).
 *
 * @param {HTMLElement} currentEl the region returned by `renderForecast`
 * @param {object|null} current a CurrentConditions, or null
 * @param {number|null} [ageMs] from `observationAgeMs`, for the FR-011 notice
 * @param {object} [place] the Place being described, for the heading and stamp
 */
export function renderCurrent(currentEl, current, ageMs = null, place = DEFAULT_PLACE) {
  currentEl.replaceChildren();
  delete currentEl.dataset.observedAt;

  if (!current || current.temperature === null) return;

  // Names the region for assistive technology, distinctly from the forecast
  // that follows it (FR-016). A real heading rather than an aria-label: it is
  // useful to everyone, and it puts the panel in the document outline where a
  // screen-reader user can find it by heading navigation.
  const heading = el('h2', 'current__heading', `Right now in ${place.name}`);
  heading.id = CURRENT_HEADING_ID;
  currentEl.setAttribute('aria-labelledby', CURRENT_HEADING_ID);
  currentEl.append(heading);

  const art = el('div', 'current__art');
  // The night rule lives in current.js: the shared condition mapping must keep
  // its daytime sprites for the bar, the daily detail and the hourly strip.
  art.append(sprite(spriteForCurrent(current.condition, current.isDay)));
  currentEl.append(art);

  const temp = el('p', 'current__temp');
  temp.append(
    srOnly('Temperature now '),
    document.createTextNode(temperatureLabel(current.temperature))
  );
  currentEl.append(temp);

  currentEl.append(
    el('p', 'current__condition', current.condition?.label ?? NO_VALUE)
  );

  // 005: one sentence annotating the headline, placed after the hero block and
  // before the supporting values so it reads as a note on the temperature rather
  // than as another row in the list below (VS-001).
  //
  // Appended only when there is something to say. Never an element with empty
  // text: FR-005 forbids a placeholder, a dash, or a reserved gap, and an empty
  // <p> still occupies a line box and still shifts everything under it.
  const comparison = comparisonLabel(temperatureComparison(current));
  if (comparison !== null) {
    currentEl.append(el('p', 'current__comparison', comparison));
  }

  const list = el('dl', 'current__list');
  for (const [label, format] of CURRENT_ROWS) {
    const row = el('div', 'current__row');
    row.append(
      el('dt', 'current__label', label),
      el('dd', 'current__value', format(current))
    );
    list.append(row);
  }
  currentEl.append(list);

  // FR-005/FR-006: the moment the reading describes, taken from the reading
  // itself. Never Date.now() — a saved copy must keep naming when it was
  // actually observed, which is the entire point of stamping it at all.
  // `clockLabel` slices the ISO form rather than parsing it, so the provider's
  // wall-clock time is not re-interpreted in the visitor's zone.
  const observedAt = clockLabel(current.time);
  if (observedAt !== NO_VALUE) {
    currentEl.dataset.observedAt = current.time;
  }
  currentEl.append(
    el(
      'p',
      'current__observed',
      observedAt === NO_VALUE
        ? 'Observation time unknown'
        // Named from the place, never from the provider's timezone
        // abbreviation, which returns "GMT+9" rather than "JST" and would read
        // as a bug (006 FR-008a, research R5).
        : `Observed at ${observedAt}, ${localTimeLabel(place)}`
    )
  );

  // FR-014. These values are measurements; everything below the panel is a
  // prediction. Without saying so, the panel's temperature sitting a degree
  // away from the hourly strip's tile for the same hour reads as a bug rather
  // than as two different claims about the world. Said in words, not only in
  // the accent edge, so the distinction never rests on colour (VS-004).
  currentEl.append(
    el(
      'p',
      'current__note',
      'Measured now — the 7 days below are forecast.'
    )
  );

  // FR-011: a separate statement, not a subtler timestamp. VS-005 forbids
  // leaning on the visitor to notice an older number and work out what it
  // means. Fixed text rather than a duration — FR-011 asks whether the reading
  // is current, not by how much it missed, and a second relative-time string
  // would compete with the footer's "Updated N minutes ago" stamp.
  if (isObservationStale(ageMs)) {
    currentEl.append(
      el('p', 'current__stale', 'This reading is no longer current.')
    );
  }
}

/**
 * Replace the detail region with one day's nine values (FR-007), or with the
 * not-available message when that day has no forecast (FR-011).
 *
 * Touches nothing but the detail region and the day controls' selected state.
 * It must never rebuild a day control — see research R2.
 *
 * A description list rather than a <table>: these are label/value pairs, not a
 * two-dimensional grid, and <dl> both announces correctly and reflows to a
 * single column at 320px without the layout gymnastics a real table needs.
 *
 * @param {HTMLElement} detailEl the region returned by `renderForecast`
 * @param {object} day a DailyForecast, including its `detail`
 * @param {HTMLElement} [barEl] the forecast bar, for moving the selected state
 */
export function renderDetail(detailEl, day, barEl) {
  detailEl.replaceChildren();
  if (!day) return;

  // Deliberately not `data-date`: that attribute identifies a day *control*,
  // and reusing it here would make the table match the selection and click
  // selectors that scan for day buttons.
  detailEl.dataset.detailDate = day.date;
  markSelected(barEl, day.date);

  detailEl.append(el('h2', 'detail__heading', dayHeading(day)));

  if (day.isAvailable) {
    const detail = day.detail ?? {};
    const list = el('dl', 'detail__list');

    for (const [label, format] of DETAIL_ROWS) {
      const row = el('div', 'detail__row');
      row.append(el('dt', 'detail__label', label), el('dd', 'detail__value', format(detail)));
      list.append(row);
    }

    detailEl.append(list);
  } else {
    // No values at all for this day. Say so plainly — never zeros, and never
    // dashes that could be mistaken for measured data (FR-011).
    detailEl.append(
      el('p', 'detail__empty', 'No detailed forecast is available for this day.')
    );
  }

  // aria-live is switched on only *after* the region first holds content, so
  // the initial render — which happens with no visitor input at all (FR-004) —
  // is not read out on page load. Every later replacement is announced, which
  // is what FR-014 actually asks for.
  if (detailEl.dataset.live !== 'on') {
    detailEl.setAttribute('aria-live', 'polite');
    detailEl.setAttribute('aria-atomic', 'true');
    detailEl.dataset.live = 'on';
  }
}

/**
 * One hour of the strip, as a real <button>.
 *
 * Four values and no more (FR-003). The strip's whole reason for existing is
 * that a day can be read in one sweep; a fifth value per tile would make it the
 * dense grid the feature was specified to avoid.
 *
 * A plain button for the same reason the day controls are: it is keyboard
 * operable with no roving-tabindex machinery. Twenty-four of them is a lot of
 * Tab stops, which is what the skip link exists to answer (research R9).
 */
function renderHour(hour, isPast) {
  const item = el('li', 'hour-slot');

  const button = el('button', 'hour');
  button.type = 'button';
  button.dataset.hour = hour.time;
  if (isPast) button.classList.add('hour--past');

  button.append(el('p', 'hour__time', hour.time));

  const art = el('div', 'hour__art');
  art.append(sprite(hour.condition.spriteId));
  button.append(art);

  const temp = el('p', 'hour__temp');
  temp.append(srOnly('Temperature '), document.createTextNode(temperatureLabel(hour.temperature)));
  button.append(temp);

  const rain = el('p', 'hour__rain');
  rain.append(srOnly('Chance of rain '), document.createTextNode(percentLabel(hour.precipChance)));
  button.append(rain);

  // Names the action rather than restating the tile, which the button's own
  // text already announces.
  button.append(srOnly(`Show the full forecast for ${hour.time}`));

  item.append(button);
  return item;
}

/**
 * The hourly strip for one day (FR-001, FR-002).
 *
 * Called on a data load and on a day selection — never when only the chosen
 * hour changed. Rebuilding here would destroy the tile the visitor just
 * activated, drop keyboard focus, and move the strip under their finger, which
 * FR-013 forbids (research R8). Moving the chosen marking is `markChosenHour`.
 *
 * Reads `hours.length` rather than assuming 24: the provider's uniform grid is
 * an observation, not a guarantee (FR-024, research R2).
 *
 * @param {HTMLElement} hoursEl the region returned by `renderForecast`
 * @param {object} day a DailyForecast, including its `hours`
 * @param {string|null} nowLabel the current hour in the provider's frame, or null
 */
export function renderHours(hoursEl, day, nowLabel) {
  hoursEl.replaceChildren();
  if (!day) return;

  hoursEl.dataset.hoursDate = day.date;

  const hours = Array.isArray(day.hours) ? day.hours : [];

  if (hours.length === 0) {
    // Either a placeholder day or a day the provider sent no hours for. Say so
    // plainly — never an empty strip, and never invented hours (FR-017). The
    // daily table above is untouched and keeps working.
    hoursEl.append(
      el('p', 'hours__empty', 'No hour-by-hour forecast is available for this day.')
    );
    return;
  }

  const list = el('ul', 'hours');
  for (const hour of hours) {
    // Only today has a past. On any other day every hour is still ahead.
    const isPast = Boolean(day.isToday && nowLabel && hour.time < nowLabel);
    list.append(renderHour(hour, isPast));
  }
  hoursEl.append(list);
}

/**
 * The nine FR-007 values for one hour, in the order the spec fixes them.
 *
 * A closed list, like DETAIL_ROWS above. Note that every formatter here already
 * existed for the daily table — the hourly values are the same quantities in
 * the same units, so `format.js` needed no change at all (research R5). The
 * `0`-versus-`null` discipline comes along with them.
 */
const HOUR_ROWS = [
  ['Temperature', (h) => temperatureLabel(h.temperature)],
  ['Feels like', (h) => temperatureLabel(h.apparent)],
  ['Condition', (h) => h.condition?.label ?? NO_VALUE],
  ['Chance of rain', (h) => percentLabel(h.precipChance)],
  ['Rainfall', (h) => precipitationLabel(h.precipAmount)],
  ['Wind', (h) => windSpeedLabel(h.windSpeed)],
  ['Wind from', (h) => windDirectionLabel(h.windDirection)],
  ['Humidity', (h) => percentLabel(h.humidity)],
  ['UV index', (h) => uvIndexLabel(h.uvIndex)]
];

/**
 * Move the chosen state onto the tile whose hour matches, and off every other.
 *
 * Sets attributes on existing tiles and nothing else — the same discipline as
 * `markSelected`, and for a sharper reason: FR-013 forbids the strip moving or
 * reflowing when an hour is chosen, and rebuilding a tile would both drop
 * keyboard focus and shift the tile out from under the visitor's finger.
 *
 * A no-op when there is no strip or the strip has no tiles.
 */
function markChosenHour(hoursEl, label) {
  if (!hoursEl) return;

  for (const tile of hoursEl.querySelectorAll('button[data-hour]')) {
    const isChosen = tile.dataset.hour === label;
    tile.classList.toggle('hour--chosen', isChosen);
    if (isChosen) {
      tile.setAttribute('aria-current', 'true');
    } else {
      tile.removeAttribute('aria-current');
    }
  }
}

/**
 * Replace the hour panel with one hour's nine values (FR-007), or with the
 * not-available message when the day has no hours (FR-017).
 *
 * Touches the panel and the tiles' chosen state, and nothing else. It must
 * never rebuild the strip, move it, or scroll the page — see `renderHours`.
 *
 * A description list for the same reason the daily table is one: these are
 * label/value pairs, not a grid, and a <dl> both announces correctly and
 * reflows to a single column at 320px.
 *
 * @param {HTMLElement} hourDetailEl the panel returned by `renderForecast`
 * @param {object} day the DailyForecast the hour belongs to
 * @param {object|null} hour the chosen HourlyForecast
 * @param {HTMLElement} [hoursEl] the strip, for moving the chosen state
 */
export function renderHourDetail(hourDetailEl, day, hour, hoursEl) {
  hourDetailEl.replaceChildren();
  markChosenHour(hoursEl, hour?.time ?? null);

  if (!day) return;

  if (!hour) {
    // Nothing to show, and the strip is already saying why. Keep the panel
    // empty rather than repeating the message twice on one screen.
    delete hourDetailEl.dataset.hourTime;
    return;
  }

  hourDetailEl.dataset.hourTime = hour.time;

  // Names the hour *and* its day, so the panel can never be mistaken for
  // another day's hour after a day switch (FR-008).
  hourDetailEl.append(
    el('h3', 'hour-detail__heading', `${dayHeading(day)} at ${hour.time}`)
  );

  const list = el('dl', 'hour-detail__list');
  for (const [label, format] of HOUR_ROWS) {
    const row = el('div', 'hour-detail__row');
    row.append(
      el('dt', 'hour-detail__label', label),
      el('dd', 'hour-detail__value', format(hour))
    );
    list.append(row);
  }
  hourDetailEl.append(list);

  // Same deferred-live trick as the daily table: the panel is populated on the
  // initial render with no visitor input at all (FR-010), and announcing that
  // would talk over the page load. Every later change is announced (FR-019).
  if (hourDetailEl.dataset.live !== 'on') {
    hourDetailEl.setAttribute('aria-live', 'polite');
    hourDetailEl.setAttribute('aria-atomic', 'true');
    hourDetailEl.dataset.live = 'on';
  }
}

/**
 * Scroll the strip so a given hour is visible, centred where there is room.
 *
 * Sets the container's **own** `scrollLeft`. It must never be tempting to reach
 * for `tile.scrollIntoView()` here: that walks every scrollable ancestor, so
 * pulling a tile into view horizontally also scrolls the *page* vertically —
 * which is exactly what FR-013 forbids when an hour is chosen. Keeping the
 * scroll inside the container is what lets FR-011 and FR-013 both hold
 * (research R7).
 *
 * A no-op when the strip is not scrollable or the hour is not present.
 *
 * @param {HTMLElement} hoursEl
 * @param {string|null} label
 * @param {boolean} [instant] true when the visitor has asked for reduced motion
 */
export function revealHour(hoursEl, label, instant = false) {
  if (!hoursEl || !label) return;

  const list = hoursEl.querySelector('.hours');
  const tile = hoursEl.querySelector(`button[data-hour="${label}"]`);
  if (!list || !tile || typeof list.scrollTo !== 'function') return;

  const left = tile.offsetLeft - (list.clientWidth - tile.offsetWidth) / 2;
  list.scrollTo({
    left: Math.max(0, left),
    behavior: instant ? 'auto' : 'smooth'
  });
}

/**
 * The unavailable-data message (FR-009).
 *
 * Carries no raw error text, no status code, and above all no invented
 * weather values.
 */
export function renderError(rootEl) {
  rootEl.replaceChildren();
  setState(rootEl, 'error', false);

  const panel = el('div', 'panel panel--error');
  panel.append(
    el('p', 'panel__art', '× × ×'),
    el('p', 'panel__message', 'The forecast is unavailable right now.'),
    el('p', 'panel__hint', 'Check your connection and reload the page.')
  );
  rootEl.append(panel);
}

export { NO_VALUE };

/**
 * Rename every surface that names the city (006 FR-008a, SC-011).
 *
 * Six of them, and the rule is all-or-nothing: while another place's weather is
 * shown, none may still say Tata. The tab title is the one that would be easiest
 * to forget and the most visible when wrong — it is how a visitor with many tabs
 * open finds this one again.
 *
 * The `<meta>` description is set for consistency rather than for crawlers: the
 * page is client-rendered, so a crawler sees the served default either way.
 *
 * Called on every render, including the first, where it writes back exactly the
 * values `index.html` already ships — so the default page is unchanged.
 *
 * @param {object} place
 */
export function renderIdentity(place = DEFAULT_PLACE) {
  document.title = pageTitle(place);

  const description = document.querySelector('meta[name="description"]');
  if (description) description.setAttribute('content', pageDescription(place));

  const title = document.querySelector('.masthead__title');
  if (title) title.textContent = `${place.name} Weather`;

  const location = document.querySelector('.masthead__location');
  if (location) location.textContent = locationLabel(place);
}

/**
 * The search results list, or nothing (006 FR-005, FR-006).
 *
 * Each match is a real <button>, for the same reason the day controls are:
 * native buttons are keyboard-operable and focusable with no roving-tabindex
 * machinery (FR-019). The index is carried in a data attribute so one delegated
 * listener can resolve a click back to a Place.
 *
 * **Nothing is ever auto-selected**, including when exactly one place comes
 * back (FR-005). "Tata" alone matches 21 settlements, so picking the first
 * would confidently show Moroccan weather to someone who meant Hungary — and a
 * single result is not proof of a single meaning, only of a narrow query.
 *
 * The list is emptied and hidden when there are no places, so it never occupies
 * space or holds a stale match a visitor could still tab to.
 */
export function renderResults(resultsEl, places = []) {
  if (!resultsEl) return;

  resultsEl.replaceChildren();

  if (places.length === 0) {
    resultsEl.hidden = true;
    return;
  }

  places.forEach((place, index) => {
    const item = el('li', 'search__result');

    const button = el('button', 'search__match');
    button.type = 'button';
    button.dataset.placeIndex = String(index);
    // textContent, never innerHTML — place names are provider data.
    button.textContent = matchLabel(place);
    // The country is what distinguishes same-named places, and it is already in
    // the label, so the accessible name needs nothing added (FR-018).

    item.append(button);
    resultsEl.append(item);
  });

  resultsEl.hidden = false;
}

/**
 * What happened to the last search (006 FR-010, FR-011, FR-013, FR-018).
 *
 * One line of text in a region marked `role="status"`, so every outcome is
 * announced without the visitor having to hunt for it (SC-008). The state is
 * also written to a data attribute, which is what lets the stylesheet
 * distinguish the three by more than colour (VS-003).
 *
 * Writing an empty string clears both the text and the announcement, which is
 * what a chosen match does.
 *
 * @param {HTMLElement} statusEl
 * @param {string} state one of searching | empty | failed | too-short | ok | idle
 * @param {string} [message] the visitor-facing text
 */
export function renderSearchStatus(statusEl, state, message = '') {
  if (!statusEl) return;

  statusEl.dataset.state = state;
  statusEl.textContent = message;
}
