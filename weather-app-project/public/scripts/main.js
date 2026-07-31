/**
 * Entry point. Orchestration only — no logic of its own.
 *
 *   renderLoading
 *     -> readCache
 *          hit  -> renderForecast
 *          miss -> fetchForecast
 *                    ok   -> writeCache, renderForecast
 *                    fail -> readStaleCache
 *                              hit  -> renderForecast (stale)
 *                              miss -> renderError
 */

import { readCache, readStaleCache, writeCache } from './cache.js';
import { fetchForecast } from './weather-api.js';
import { renderLoading, renderForecast, renderError } from './render.js';

async function start() {
  const root = document.getElementById('forecast-root');
  if (!root) return;

  renderLoading(root);

  const cached = readCache();
  if (cached) {
    renderForecast(root, cached);
    return;
  }

  try {
    const forecastSet = await fetchForecast();
    writeCache(forecastSet);
    renderForecast(root, forecastSet);
  } catch (error) {
    // Detail goes to the console for debugging; the visitor sees only the
    // friendly message rendered below (FR-009).
    console.warn('[tata-weather] forecast unavailable:', error);

    const stale = readStaleCache();
    if (stale) {
      renderForecast(root, stale, { isStale: true });
    } else {
      renderError(root);
    }
  }
}

start();
