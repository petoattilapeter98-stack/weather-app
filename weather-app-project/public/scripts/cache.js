/**
 * A single localStorage record holding the last forecast for each place seen.
 *
 * Two jobs: keep API calls sparing (Constitution IV — the forecast API is the
 * one recurring cost surface in this architecture), and supply the "last
 * updated" timestamp for FR-013.
 *
 * Every path here is defensive. A cache is an optimisation; a broken one must
 * degrade to a miss, never to an error the visitor can see.
 */

import { placeKey } from './place.js';

// Bumped on every shape change, because bumping *is* the migration: an entry
// that fails the version check below is discarded and refetched, which is why
// no migration code exists here.
//   v1 -> v2  days gained `detail`   (002, research R6)
//   v2 -> v3  days gained `hours`    (003, data-model §5)
//   v3 -> v4  forecast model pinned  (research R9)
//   v4 -> v5  set gained `current`   (004, data-model §5)
//   v5 -> v6  current gained `previousTemperature` (005, data-model §4)
//   v6 -> v7  one record per place, keyed by coordinates (006, data-model §5)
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
// v7 is not optional either. A v6 entry is a bare forecast set carrying
// `location: 'Tata, Hungary'` and Budapest's UTC offset, with nothing saying
// which place it describes. Read under the new shape it could name no city, and
// its offset would be applied to whatever city happened to be on screen —
// Budapest's clock over Tokyo's weather (006 FR-016, data-model §5).
export const CACHE_KEY = 'tata-weather-forecast-v7';
export const SCHEMA_VERSION = 7;
// Unchanged by 004. The "right now" panel discloses its age rather than being
// refetched more often: shortening this is the only alternative that genuinely
// makes the reading fresher, and it multiplies the one recurring cost this
// architecture cannot eliminate (Constitution IV, 004 spec Clarifications).
export const TTL_MS = 30 * 60 * 1000;

/**
 * How many places keep a saved copy at once.
 *
 * A bound, not a tuning parameter with a story. Two or three is the realistic
 * working set; eight leaves room without approaching the ~5 MB quota (worst
 * case ≈ 104 KB). What matters is that there *is* a bound: without one, every
 * city a visitor ever looked at leaves a permanent ~13 KB record and nothing
 * removes it (006 research R7).
 *
 * Eviction is by oldest `expiresAt` rather than true least-recently-used,
 * because `writeCache` already holds that timestamp and LRU would mean writing
 * to storage on every read.
 */
export const MAX_PLACES = 8;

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

/** A forecast set usable enough to render. */
function isUsableSet(set) {
  return Boolean(
    set &&
      typeof set === 'object' &&
      Array.isArray(set.days) &&
      set.days.length === FORECAST_DAYS
  );
}

/**
 * Read and validate the whole record.
 *
 * @returns {{ schemaVersion: number, places: Record<string, {expiresAt: number, forecastSet: object}> } | null}
 */
function readRecord() {
  const storage = getStorage();
  if (!storage) return null;

  let raw;
  try {
    raw = storage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let record;
  try {
    record = JSON.parse(raw);
  } catch {
    return null;
  }

  // Bumping SCHEMA_VERSION is the migration mechanism: old records fail this
  // check and are simply refetched, so no migration code is ever written.
  if (
    !record ||
    typeof record !== 'object' ||
    Array.isArray(record) ||
    record.schemaVersion !== SCHEMA_VERSION ||
    !record.places ||
    typeof record.places !== 'object' ||
    Array.isArray(record.places)
  ) {
    return null;
  }

  return record;
}

/**
 * The stored entry for one place, or null.
 *
 * **Never falls back to another place's entry.** That is the whole point of the
 * per-place shape (FR-015, SC-009), and this is the function where the mistake
 * would be easiest to make and hardest to see — a fallback would surface only
 * as one city showing another's weather, with every value plausible.
 */
function entryFor(place) {
  const record = readRecord();
  if (!record) return null;

  const entry = record.places[placeKey(place)];
  if (
    !entry ||
    typeof entry !== 'object' ||
    Array.isArray(entry) ||
    typeof entry.expiresAt !== 'number' ||
    !Number.isFinite(entry.expiresAt) ||
    !isUsableSet(entry.forecastSet)
  ) {
    return null;
  }

  return entry;
}

/**
 * The cached forecast for this place, if one is present and still fresh.
 * @param {object} place
 * @param {number} [nowMs]
 * @returns {object | null}
 */
export function readCache(place, nowMs = Date.now()) {
  const entry = entryFor(place);
  if (!entry) return null;
  return nowMs < entry.expiresAt ? entry.forecastSet : null;
}

/**
 * The cached forecast for this place regardless of age — the fallback when a
 * fetch fails and showing something slightly stale beats showing nothing.
 *
 * Still scoped to the place asked for. A stale copy of the *wrong* city is not
 * a degraded answer, it is a wrong one, and it would appear exactly when the
 * visitor is least able to tell (FR-015, SC-009).
 *
 * @param {object} place
 * @returns {object | null}
 */
export function readStaleCache(place) {
  const entry = entryFor(place);
  return entry ? entry.forecastSet : null;
}

/**
 * Best-effort write. Silently does nothing if storage is unavailable or full.
 * @param {object} place
 * @param {object} forecastSet
 */
export function writeCache(place, forecastSet) {
  const storage = getStorage();
  if (!storage) return;

  const fetchedAt =
    typeof forecastSet?.fetchedAt === 'number' && Number.isFinite(forecastSet.fetchedAt)
      ? forecastSet.fetchedAt
      : Date.now();

  // A record that fails validation is replaced wholesale rather than repaired —
  // the same discard-and-refetch rule the version check applies.
  const places = { ...(readRecord()?.places ?? {}) };
  const key = placeKey(place);

  places[key] = { expiresAt: fetchedAt + TTL_MS, forecastSet };

  // Evict oldest-first until within the bound. A loop rather than a single
  // removal because a record written by a future version, or hand-edited, may
  // arrive already over the cap.
  const keys = Object.keys(places);
  if (keys.length > MAX_PLACES) {
    keys
      .filter((candidate) => candidate !== key)
      .sort((a, b) => places[a].expiresAt - places[b].expiresAt)
      .slice(0, keys.length - MAX_PLACES)
      .forEach((oldest) => delete places[oldest]);
  }

  try {
    storage.setItem(CACHE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, places }));
  } catch {
    // Quota exceeded, private mode, storage disabled — all survivable.
  }
}
