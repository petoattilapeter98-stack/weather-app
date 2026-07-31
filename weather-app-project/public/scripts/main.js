/**
 * Entry point. Orchestration only — no logic of its own.
 *
 *   renderLoading
 *     -> readCache
 *          hit  -> show
 *          miss -> fetchForecast
 *                    ok   -> writeCache, show
 *                    fail -> readStaleCache
 *                              hit  -> show (stale)
 *                              miss -> renderError
 *
 * `show` renders the bar once and then the detail for the resolved day. Every
 * selection decision goes through `resolveSelectedDate` rather than being
 * reasoned about here, and a single delegated listener serves all seven days.
 */

import { readCache, readStaleCache, writeCache } from './cache.js';
import { fetchForecast } from './weather-api.js';
import { resolveSelectedDate } from './selection.js';
import { renderLoading, renderForecast, renderDetail, renderError } from './render.js';

async function start() {
  const root = document.getElementById('forecast-root');
  if (!root) return;

  renderLoading(root);

  /** The visitor's current choice. Not persisted — a reload starts on today. */
  let selectedDate = null;
  /** The days currently on offer, so the click handler can resolve a date to a day. */
  let currentDays = [];
  /** The region `renderDetail` writes into, handed back by `renderForecast`. */
  let detailEl = null;

  function dayFor(date) {
    return currentDays.find((day) => day.date === date) ?? null;
  }

  /**
   * Bring the detail table into view after a selection (FR-020).
   *
   * `block: 'nearest'` is doing the real work: it is a no-op when the element
   * is already fully visible, so a desktop visitor — bar and table both on
   * screen — never sees the page move, and only the stacked narrow layout
   * actually scrolls. That is exactly "when the table is not already visible"
   * without hand-written visibility maths.
   *
   * Called from the click handler alone. Scrolling on the initial render would
   * yank the masthead away before the visitor had done anything.
   */
  function revealDetail() {
    if (!detailEl?.scrollIntoView) return;

    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    detailEl.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }

  /**
   * Render the bar, then the detail for the resolved day.
   *
   * No scrolling here: the initial render must leave the page where the
   * visitor arrived (research R7).
   */
  function show(forecastSet, options) {
    currentDays = forecastSet.days;
    detailEl = renderForecast(root, forecastSet, options);
    // FR-004 on first load; FR-015 on a refresh — one call covers both, and
    // the day-rollover fallback comes free.
    selectedDate = resolveSelectedDate(currentDays, selectedDate);
    renderDetail(detailEl, dayFor(selectedDate), root);
  }

  /**
   * One delegated listener for all seven days (FR-001, FR-009).
   *
   * Bound to the root once, so it survives every re-render and costs one
   * listener rather than seven. It refetches nothing: all seven days' detail
   * is already in memory, which is what keeps the API request count flat
   * however much the visitor clicks (FR-010).
   */
  root.addEventListener('click', (event) => {
    // Scoped to buttons: the detail region carries its own date attribute, and
    // an unscoped match would treat a click on the table as a day selection.
    const control = event.target.closest('button[data-date]');
    if (!control || !root.contains(control)) return;

    const day = dayFor(control.dataset.date);
    if (!day) return;

    selectedDate = day.date;
    renderDetail(detailEl, day, root);
    revealDetail();
  });

  const cached = readCache();
  if (cached) {
    show(cached);
    return;
  }

  try {
    const forecastSet = await fetchForecast();
    writeCache(forecastSet);
    show(forecastSet);
  } catch (error) {
    // Detail goes to the console for debugging; the visitor sees only the
    // friendly message rendered below (FR-009).
    console.warn('[tata-weather] forecast unavailable:', error);

    const stale = readStaleCache();
    if (stale) {
      show(stale, { isStale: true });
    } else {
      renderError(root);
    }
  }
}

start();
