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
import { searchPlaces } from './geocode.js';
import { resolveSelectedDate } from './selection.js';
import { hoursForDay, currentHourLabel, resolveChosenHour } from './hours.js';
import { observationAgeMs } from './current.js';
import {
  renderLoading,
  renderForecast,
  renderCurrent,
  renderIdentity,
  renderResults,
  renderSearchStatus,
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

  /** The matches currently on offer, so a click can resolve back to a Place. */
  let results = [];
  /**
   * Monotonic, incremented on every submission (006 FR-014, data-model §6).
   *
   * A response is applied only if its token still matches on arrival, so when
   * two searches overlap the visitor sees the one they submitted last — never
   * an earlier one landing late and overwriting it.
   *
   * It guards **both** requests, not just the search. The forecast fetch that
   * follows a chosen match is the slower of the two, and it is the one whose
   * late arrival would replace a city the visitor has since moved on from — the
   * visible half of FR-014, and the half a token on the search alone would miss.
   */
  let searchToken = 0;

  const searchForm = document.getElementById('city-search');
  const searchInput = document.getElementById('city-search-input');
  const statusEl = document.getElementById('search-status');
  const resultsEl = document.getElementById('search-results');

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

  /** Clear the match list; the visitor's task there is finished (FR-019a). */
  function clearResults() {
    results = [];
    renderResults(resultsEl, results);
  }

  /**
   * Load and show one place's weather, reusing the existing cache-then-fetch
   * ladder (FR-008, FR-012).
   *
   * `token` is captured by the caller before the first await. Every branch
   * re-checks it before touching the page, so a response for a place the
   * visitor has moved on from is discarded silently — never rendered, and never
   * reported as a failure (FR-014).
   */
  async function showPlace(place, token) {
    const cached = readCache(place);
    if (cached) {
      if (token !== searchToken) return false;
      show(cached);
      return true;
    }

    try {
      const forecastSet = await fetchForecast(place);
      writeCache(place, forecastSet);
      if (token !== searchToken) return false;
      show(forecastSet);
      return true;
    } catch (error) {
      console.warn('[tata-weather] forecast unavailable:', error);
      if (token !== searchToken) return false;

      const stale = readStaleCache(place);
      if (stale) {
        show(stale, { isStale: true });
        return true;
      }

      // FR-012: name the city that failed, and leave the search bar usable so
      // another search can be made without a reload. Distinct from a *search*
      // failure, which never names a city because none was chosen.
      renderSearchStatus(
        statusEl,
        'failed',
        `We couldn't load the forecast for ${place.name}. Try again, or search for somewhere else.`
      );
      return false;
    }
  }

  /**
   * One submission (FR-003, FR-004).
   *
   * `preventDefault` first and unconditionally: without it the form navigates,
   * and every branch below would race a page load.
   */
  searchForm?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const query = searchInput?.value ?? '';
    const token = (searchToken += 1);

    const trimmed = query.trim();
    if (trimmed.length === 0) {
      // FR-004 and US2 §5: nothing requested, and nothing on the page changes —
      // including the status line, which would otherwise scold a visitor who
      // pressed Enter on an empty box by accident.
      return;
    }

    clearResults();
    renderSearchStatus(statusEl, 'searching', `Searching for "${trimmed}"…`);

    const outcome = await searchPlaces(query);
    if (token !== searchToken) return;

    if (outcome.status === 'too-short') {
      renderSearchStatus(statusEl, 'too-short', 'Type at least 2 characters to search.');
      return;
    }

    if (outcome.status === 'failed') {
      // FR-011: the weather already on the page is left exactly as it was.
      renderSearchStatus(
        statusEl,
        'failed',
        "We couldn't complete that search. Check your connection and try again."
      );
      return;
    }

    if (outcome.status === 'empty') {
      // FR-010, and again the page's weather is untouched.
      renderSearchStatus(statusEl, 'empty', `No place found for "${trimmed}".`);
      return;
    }

    results = outcome.places;
    renderResults(resultsEl, results);
    renderSearchStatus(
      statusEl,
      'ok',
      results.length === 1
        ? '1 place found. Choose it to see its weather.'
        : `${results.length} places found. Choose one to see its weather.`
    );
  });

  /**
   * One delegated listener for every match (FR-008).
   *
   * Delegated for the same reason the day and hour listeners are: it survives
   * every re-render of the list and costs one listener rather than ten.
   */
  resultsEl?.addEventListener('click', (event) => {
    const control = event.target.closest('button[data-place-index]');
    if (!control) return;

    const place = results[Number(control.dataset.placeIndex)];
    if (!place) return;

    const token = (searchToken += 1);

    clearResults();
    renderSearchStatus(statusEl, 'searching', `Loading the forecast for ${place.name}…`);
    if (searchInput) searchInput.value = '';

    showPlace(place, token).then((loaded) => {
      if (token !== searchToken) return;

      // The outcome is now on the page, so the status line has nothing left to
      // say. Cleared rather than left reading "Loading…" forever.
      if (statusEl?.dataset.state === 'searching') renderSearchStatus(statusEl, 'idle', '');

      // FR-019a. The visitor's task in the list finished the moment they picked,
      // and what they want next is to read the weather. Without this the list
      // vanishes and focus falls to the body, stranding keyboard and
      // screen-reader users at the top of the document with no signal that
      // anything changed — a search that passes a mouse test and fails everyone
      // else. The target is focusable only programmatically, so no new tab stop
      // is added and 004's FR-017 still holds.
      //
      // Only on success: when the forecast failed, the page still shows the
      // previous city, and the status line's role="status" announces the failure
      // without focus being moved to weather that is not the visitor's.
      if (loaded) currentEl?.focus();
    });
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
