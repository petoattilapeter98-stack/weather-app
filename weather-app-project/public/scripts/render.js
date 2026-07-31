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
  NO_VALUE
} from './format.js';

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
 * @returns {HTMLElement} the detail region for `renderDetail` to write into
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

  const list = el('ul', 'forecast');
  for (const day of forecastSet.days) {
    list.append(renderDay(day));
  }
  rootEl.append(list);

  // DOM order is fixed: notice -> bar -> detail -> freshness. The detail
  // region sits directly after the bar (FR-002) and the freshness stamp stays
  // the last thing on the page.
  const detail = el('section', 'detail');
  detail.dataset.detailRegion = '';
  rootEl.append(detail);

  rootEl.append(
    el('p', 'freshness', lastUpdatedLabel(forecastSet.fetchedAt, Date.now()))
  );

  return detail;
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
