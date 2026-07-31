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

function renderDay(day) {
  const item = el('li', 'day');
  if (day.isToday) item.classList.add('day--today');
  if (!day.isAvailable) item.classList.add('day--empty');

  const header = el('div', 'day__header');
  header.append(
    el('p', 'day__weekday', day.isToday ? 'Today' : weekdayLabel(day.date)),
    el('p', 'day__date', dateLabel(day.date))
  );
  item.append(header);

  const art = el('div', 'day__art');
  art.append(sprite(day.condition.spriteId));
  item.append(art);

  item.append(
    el('p', 'day__condition', day.isAvailable ? day.condition.label : 'No data')
  );

  const temps = el('p', 'day__temps');
  const max = el('span', 'day__temp day__temp--max');
  max.append(srOnly('High '), document.createTextNode(temperatureLabel(day.tempMax)));
  const min = el('span', 'day__temp day__temp--min');
  min.append(srOnly('Low '), document.createTextNode(temperatureLabel(day.tempMin)));
  temps.append(max, min);
  item.append(temps);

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
 * The seven-day forecast (FR-001, FR-003), its freshness stamp (FR-013), and
 * the staleness notice when cached data is standing in for a failed fetch.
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

  rootEl.append(
    el('p', 'freshness', lastUpdatedLabel(forecastSet.fetchedAt, Date.now()))
  );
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
