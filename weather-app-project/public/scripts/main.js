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
 * `show` renders the current-conditions panel and the bar once, then the detail
 * for the resolved day. Every selection decision goes through
 * `resolveSelectedDate` rather than being reasoned about here, and a single
 * delegated listener serves all seven days.
 */

import { readCache, readStaleCache, writeCache } from './cache.js';
import { fetchForecast } from './weather-api.js';
import { DEFAULT_PLACE } from './place.js';
import { resolveSelectedDate } from './selection.js';
import { hoursForDay, currentHourLabel, resolveChosenHour } from './hours.js';
import { observationAgeMs } from './current.js';
import {
  renderLoading,
  renderForecast,
  renderCurrent,
  renderIdentity,
  renderDetail,
  renderHours,
  renderHourDetail,
  revealHour,
  renderError
} from './render.js';

async function start() {
  const root = document.getElementById('forecast-root');
  if (!root) return;

  renderLoading(root);

  /**
   * The place on screen. Starts as Tata on every load and is never persisted,
   * exactly like the selected day and hour below (006 FR-002, SC-005).
   */
  let currentPlace = DEFAULT_PLACE;
  /** The visitor's current choice. Not persisted — a reload starts on today. */
  let selectedDate = null;
  /** The hour within that day. Also not persisted (data-model §6). */
  let chosenHour = null;
  /** The days currently on offer, so the click handler can resolve a date to a day. */
  let currentDays = [];
  /** The current hour in the *provider's* frame, not the visitor's. */
  let nowLabel = null;
  /** The regions the renderers write into, handed back by `renderForecast`. */
  let currentEl = null;
  let detailEl = null;
  let hoursEl = null;
  let hourDetailEl = null;

  function dayFor(date) {
    return currentDays.find((day) => day.date === date) ?? null;
  }

  function hourFor(day, label) {
    return hoursForDay(day).find((hour) => hour.time === label) ?? null;
  }

  function prefersReducedMotion() {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  /**
   * Show one day's hours, and bring the resolved hour into view.
   *
   * The scroll here is horizontal and confined to the strip, so it never moves
   * the page (research R7). It runs on a *day* change only — choosing an hour
   * must leave everything exactly where the visitor touched it (FR-013).
   */
  function showHours(day) {
    const hours = hoursForDay(day);
    // FR-010: keep the visitor's clock hour when they switch days, falling back
    // to the nearest hour this day actually has. On first load there is no
    // previous choice, so the current hour wins.
    chosenHour = resolveChosenHour(hours, chosenHour, nowLabel);

    renderHours(hoursEl, day, nowLabel);
    renderHourDetail(hourDetailEl, day, hourFor(day, chosenHour), hoursEl);
    revealHour(hoursEl, chosenHour, prefersReducedMotion());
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

    detailEl.scrollIntoView({
      block: 'nearest',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth'
    });
  }

  /**
   * Render the bar, then the detail for the resolved day.
   *
   * No scrolling here: the initial render must leave the page where the
   * visitor arrived (research R7).
   */
  function show(forecastSet, options) {
    currentDays = forecastSet.days;
    currentPlace = forecastSet.place ?? currentPlace;
    // Every surface that names the city, from the one place that knows it
    // (006 FR-008a). On the first load this writes back exactly what
    // index.html already ships, so the default page is unchanged.
    renderIdentity(currentPlace);
    nowLabel = currentHourLabel(Date.now(), forecastSet.utcOffsetSeconds);
    ({ currentEl, detailEl, hoursEl, hourDetailEl } = renderForecast(
      root,
      forecastSet,
      options
    ));
    // Rendered here and nowhere else: the panel describes the present moment,
    // not the selected day or hour, so no click path touches it and no timer
    // refreshes it (004 FR-021). The age is computed in the *provider's* frame,
    // which is why it goes through current.js rather than being worked out
    // here — this file holds no logic of its own.
    renderCurrent(
      currentEl,
      forecastSet.current,
      observationAgeMs(forecastSet.current?.time, forecastSet.utcOffsetSeconds),
      currentPlace
    );
    // FR-004 on first load; FR-015 on a refresh — one call covers both, and
    // the day-rollover fallback comes free.
    selectedDate = resolveSelectedDate(currentDays, selectedDate);
    const day = dayFor(selectedDate);
    renderDetail(detailEl, day, root);
    showHours(day);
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
    showHours(day);
    revealDetail();
  });

  /**
   * One delegated listener for every hour tile (FR-006).
   *
   * Deliberately does the bare minimum: replace the panel, move the marking.
   * No strip rebuild, no scroll, no request. The tile the visitor touched must
   * still be exactly where they touched it when this returns (FR-013) — which
   * is why there is no `revealHour` call here, and why `renderHours` is absent.
   *
   * The selector cannot overlap the day handler above: day controls carry
   * `data-date`, hour tiles carry `data-hour`, and nothing carries both.
   */
  root.addEventListener('click', (event) => {
    const tile = event.target.closest('button[data-hour]');
    if (!tile || !root.contains(tile)) return;

    const day = dayFor(selectedDate);
    const hour = hourFor(day, tile.dataset.hour);
    if (!hour) return;

    chosenHour = hour.time;
    renderHourDetail(hourDetailEl, day, hour, hoursEl);
  });

  const cached = readCache(currentPlace);
  if (cached) {
    show(cached);
    return;
  }

  try {
    const forecastSet = await fetchForecast(currentPlace);
    writeCache(currentPlace, forecastSet);
    show(forecastSet);
  } catch (error) {
    // Detail goes to the console for debugging; the visitor sees only the
    // friendly message rendered below (FR-009).
    console.warn('[tata-weather] forecast unavailable:', error);

    const stale = readStaleCache(currentPlace);
    if (stale) {
      show(stale, { isStale: true });
    } else {
      renderError(root);
    }
  }
}

start();
