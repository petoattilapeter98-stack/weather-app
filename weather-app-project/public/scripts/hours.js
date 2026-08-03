/**
 * Which hour of the selected day is being inspected.
 *
 * Pure module: imports nothing, touches no DOM, never throws.
 *
 * This exists so the feature's only real branching rules are testable — carry
 * the visitor's clock hour onto whatever day they switch to, fall back to the
 * nearest hour that day actually has, and work out which hour is "now" in the
 * *source's* time frame rather than the visitor's. `main.js` is orchestration
 * only and holds no logic of its own, so these would otherwise be untested.
 */

/** A bare `HH:MM`, as `normalizeForecast` stores an hour's time. */
const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** `'16:30'` -> 990 minutes past midnight, or null when unusable. */
function minutesOf(label) {
  if (typeof label !== 'string') return null;
  const match = CLOCK_TIME.exec(label);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * The hours a day carries, or an empty array.
 *
 * Every consumer goes through this rather than reading `day.hours` directly, so
 * "this day has no hourly data" is one shape everywhere — a placeholder day, a
 * payload with no `hourly`, and a day the source simply skipped all look alike.
 *
 * @param {{hours?: unknown} | null | undefined} day
 * @returns {Array<object>}
 */
export function hoursForDay(day) {
  const hours = day && typeof day === 'object' ? day.hours : null;
  return Array.isArray(hours) ? hours : [];
}

/**
 * The current hour, expressed in the frame the source labelled its times with.
 *
 * Deliberately *not* the visitor's local hour. The source ships times already
 * shifted into one fixed offset and without a suffix, so the only way to mark
 * the right tile as current is to compute "now" against that same offset. A
 * visitor reading the Tata forecast from Tokyo must still see Tata's current
 * hour highlighted.
 *
 * `nowMs` is a parameter rather than a `Date.now()` call so tests are not
 * clock-dependent.
 *
 * @param {number} nowMs epoch milliseconds
 * @param {number} utcOffsetSeconds the offset the source reported
 * @returns {string | null} `HH:00`, or null when either input is unusable
 */
export function currentHourLabel(nowMs, utcOffsetSeconds) {
  if (!isFiniteNumber(nowMs) || !isFiniteNumber(utcOffsetSeconds)) {
    // Degrade to "no hour is current" rather than guessing. Falling back to the
    // visitor's own timezone would confidently mark the wrong tile.
    return null;
  }

  const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
  if (Number.isNaN(shifted.getTime())) return null;

  return `${String(shifted.getUTCHours()).padStart(2, '0')}:00`;
}

/**
 * The nearest label to `target`, by absolute distance, ties going to the
 * earlier hour so the result is deterministic.
 *
 * Distance does not wrap around midnight: with only evening hours on offer,
 * 02:00 should resolve to 18:00 (sixteen hours later that same day) rather
 * than to 23:00 by wrapping backwards through midnight into a different day.
 */
function nearestLabel(entries, target) {
  const targetMinutes = minutesOf(target);
  if (targetMinutes === null) return null;

  let best = null;
  let bestDistance = Infinity;
  let bestMinutes = Infinity;

  for (const { label, minutes } of entries) {
    const distance = Math.abs(minutes - targetMinutes);
    if (distance < bestDistance || (distance === bestDistance && minutes < bestMinutes)) {
      best = label;
      bestDistance = distance;
      bestMinutes = minutes;
    }
  }

  return best;
}

/**
 * The hour that should be chosen.
 *
 * Total function. Whatever it is handed, it returns either `null` or a label
 * genuinely present in `hours` — it never names an hour that is not on offer,
 * which is what stops a stale choice surviving a day switch or a data refresh.
 *
 * Resolution order (data-model §4):
 *   1. no usable hours            -> null
 *   2. `previousLabel` is present -> keep it          (FR-010 carry-over, FR-020)
 *   3. `previousLabel` is absent  -> nearest to it    (FR-010 fallback)
 *   4. no `previousLabel`         -> nearest to `fallbackLabel`
 *   5. nothing resolves           -> the first hour
 *
 * Step 3 never fires against the current source, which supplies a uniform
 * 24-hour grid (research R2). It is implemented anyway: the alternative is code
 * that silently returns null the first time the source changes shape.
 *
 * @param {Array<{time?: unknown}>} hours the hours on offer, in order
 * @param {string | null} [previousLabel] the visitor's current choice, if any
 * @param {string | null} [fallbackLabel] where to land when there is no choice yet
 * @returns {string | null}
 */
export function resolveChosenHour(hours, previousLabel, fallbackLabel) {
  if (!Array.isArray(hours)) return null;

  const entries = [];
  for (const hour of hours) {
    const label = hour && typeof hour === 'object' ? hour.time : null;
    const minutes = minutesOf(label);
    if (minutes !== null) entries.push({ label, minutes });
  }

  if (entries.length === 0) return null;

  const previousMinutes = minutesOf(previousLabel);
  if (previousMinutes !== null) {
    // Exact match first — the ordinary case, and the one FR-010 is written in
    // terms of.
    if (entries.some((entry) => entry.label === previousLabel)) return previousLabel;
    return nearestLabel(entries, previousLabel);
  }

  return nearestLabel(entries, fallbackLabel) ?? entries[0].label;
}
