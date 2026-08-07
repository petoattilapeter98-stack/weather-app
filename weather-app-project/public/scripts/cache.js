/**
 * A single localStorage record holding the last forecast.
 *
 * Two jobs: keep API calls sparing (Constitution IV — the forecast API is the
 * one recurring cost surface in this architecture), and supply the "last
 * updated" timestamp for FR-013.
 *
 * Every path here is defensive. A cache is an optimisation; a broken one must
 * degrade to a miss, never to an error the visitor can see.
 */

// Bumped on every shape change, because bumping *is* the migration: an entry
// that fails the version check below is discarded and refetched, which is why
// no migration code exists here.
//   v1 -> v2  days gained `detail`   (002, research R6)
//   v2 -> v3  days gained `hours`    (003, data-model §5)
//   v3 -> v4  forecast model pinned  (research R9)
//   v4 -> v5  set gained `current`   (004, data-model §5)
//   v5 -> v6  current gained `previousTemperature` (005, data-model §4)
// Serving a stale-shaped entry would show an empty strip for up to the full
// TTL — data that exists upstream but was cached before the feature shipped.
//
// v4 is the one bump that is not a shape change: the shape is identical, the
// *values* were wrong. Without it, anyone holding a warm cache keeps seeing the
// biased temperatures for up to 30 minutes after the fix deploys. Discarding
// those entries costs one refetch and is the whole point of the fix landing.
// v6 matters for a reason worth spelling out: a v5 entry has a `current` with no
// `previousTemperature`, so it would render a panel that simply never shows the
// comparison line — indistinguishable from "yesterday's reading was genuinely
// unavailable", for up to the full TTL. That is the one outcome which has to
// mean what it says (005 FR-018).
export const CACHE_KEY = 'tata-weather-forecast-v6';
export const SCHEMA_VERSION = 6;
// Unchanged by 004. The "right now" panel discloses its age rather than being
// refetched more often: shortening this is the only alternative that genuinely
// makes the reading fresher, and it multiplies the one recurring cost this
// architecture cannot eliminate (Constitution IV, 004 spec Clarifications).
export const TTL_MS = 30 * 60 * 1000;

const FORECAST_DAYS = 7;

/**
 * Reading `globalThis.localStorage` can itself throw in some privacy modes,
 * so even the lookup is guarded.
 */
function getStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Read and validate the stored entry.
 * @returns {{ schemaVersion: number, expiresAt: number, forecastSet: object } | null}
 */
function readEntry() {
  const storage = getStorage();
  if (!storage) return null;

  let raw;
  try {
    raw = storage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let entry;
  try {
    entry = JSON.parse(raw);
  } catch {
    return null;
  }

  // Bumping SCHEMA_VERSION is the migration mechanism: old entries fail this
  // check and are simply refetched, so no migration code is ever written.
  if (
    !entry ||
    typeof entry !== 'object' ||
    Array.isArray(entry) ||
    entry.schemaVersion !== SCHEMA_VERSION ||
    typeof entry.expiresAt !== 'number' ||
    !Number.isFinite(entry.expiresAt)
  ) {
    return null;
  }

  const set = entry.forecastSet;
  if (
    !set ||
    typeof set !== 'object' ||
    !Array.isArray(set.days) ||
    set.days.length !== FORECAST_DAYS
  ) {
    return null;
  }

  return entry;
}

/**
 * The cached forecast, if one is present and still fresh.
 * @param {number} [nowMs]
 * @returns {object | null}
 */
export function readCache(nowMs = Date.now()) {
  const entry = readEntry();
  if (!entry) return null;
  return nowMs < entry.expiresAt ? entry.forecastSet : null;
}

/**
 * The cached forecast regardless of age — the fallback when a fetch fails and
 * showing something slightly stale beats showing nothing.
 * @returns {object | null}
 */
export function readStaleCache() {
  const entry = readEntry();
  return entry ? entry.forecastSet : null;
}

/**
 * Best-effort write. Silently does nothing if storage is unavailable or full.
 * @param {object} forecastSet
 */
export function writeCache(forecastSet) {
  const storage = getStorage();
  if (!storage) return;

  const fetchedAt =
    typeof forecastSet?.fetchedAt === 'number' && Number.isFinite(forecastSet.fetchedAt)
      ? forecastSet.fetchedAt
      : Date.now();

  try {
    storage.setItem(
      CACHE_KEY,
      JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        expiresAt: fetchedAt + TTL_MS,
        forecastSet
      })
    );
  } catch {
    // Quota exceeded, private mode, storage disabled — all survivable.
  }
}
