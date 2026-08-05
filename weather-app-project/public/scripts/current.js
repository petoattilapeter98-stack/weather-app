/**
 * Current-conditions logic: which sprite, and how old the reading is.
 *
 * Pure module: imports nothing, touches no DOM, never throws.
 *
 * This exists so the feature's only real branching rules are testable — pick a
 * night sprite without mistaking "no daylight signal" for "night", and work out
 * an observation's age in the *source's* time frame rather than the visitor's.
 * `main.js` is orchestration only and `render.js` is deliberately logic-free,
 * so these would otherwise be the two files nobody tests.
 */

/**
 * How old a reading may be before the panel says it is no longer current.
 *
 * Deliberately *not* colocated with `TTL_MS` in cache.js. Retention and
 * freshness answer different questions — how often we ask the source, versus
 * how old a reading may be before we stop calling it "now" — and putting them
 * side by side invites a later edit that silently ties them together.
 *
 * 30 minutes, not the 20 the spec first proposed. The source quantises its
 * observations to 15-minute steps, so up to a quarter of an hour of age is
 * inherent before the saved copy adds anything; at 20 minutes this notice would
 * have fired for roughly 58% of the retention window and become wallpaper
 * (research R2).
 */
export const STALE_AFTER_MS = 30 * 60 * 1000;

/** `YYYY-MM-DDTHH:MM`, seconds optional. Hours and minutes are range-checked. */
const ISO_LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:\d{2})?$/;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * How long ago the observation was taken, in milliseconds.
 *
 * The whole subtlety is the time frame. `timezone=` makes the source shift its
 * times into one fixed offset and drop the suffix, so `2026-08-04T16:45` means
 * 16:45 *in Tata* — not 16:45 UTC, and not 16:45 wherever the visitor is.
 * Building a Date from it directly re-interprets it in the visitor's zone: a
 * reader in Tokyo would see every reading as seven hours stale, one in London
 * as an hour in the future. Correct in Budapest, wrong everywhere else, and
 * invisible to anyone testing from Budapest.
 *
 * So the wall-clock reading is parsed *as if* UTC and then un-shifted by the
 * offset the source itself reported — the same manoeuvre `currentHourLabel`
 * performs in the opposite direction.
 *
 * @param {unknown} observationTime ISO local datetime, no offset suffix
 * @param {unknown} utcOffsetSeconds the offset the source reported
 * @param {number} [nowMs]
 * @returns {number | null} milliseconds, clamped at 0; null when unusable
 */
export function observationAgeMs(observationTime, utcOffsetSeconds, nowMs = Date.now()) {
  if (typeof observationTime !== 'string' || !ISO_LOCAL_DATETIME.test(observationTime)) {
    return null;
  }
  if (!isFiniteNumber(utcOffsetSeconds) || !isFiniteNumber(nowMs)) return null;

  const asIfUtc = Date.parse(`${observationTime}Z`);
  if (Number.isNaN(asIfUtc)) return null;

  const observedMs = asIfUtc - utcOffsetSeconds * 1000;

  // Clamped, never negative. A slightly skewed client clock — or the hour
  // either side of a clock change — should read as fresh rather than as a
  // reading from the future. `lastUpdatedLabel` sets the same precedent.
  return Math.max(0, nowMs - observedMs);
}

/**
 * Is the reading old enough to warrant saying so?
 *
 * An unknown age is **not** stale. Returning true for null would fire the
 * warning on every reading whose timestamp the source omitted — precisely when
 * there is no evidence at all that the data is old.
 *
 * @param {number | null} ageMs
 * @returns {boolean}
 */
export function isObservationStale(ageMs) {
  return isFiniteNumber(ageMs) && ageMs > STALE_AFTER_MS;
}

/**
 * How now compares with the same clock hour on the previous day.
 *
 * Magnitude and direction are separated deliberately, rather than returning one
 * signed number and testing its sign at the far end. `Math.round(-0.5)` is `-0`,
 * which `===` calls equal to `0`, `Object.is` calls different, and `String()`
 * renders as `"0"`. A signed representation would make the just-under-half-a-
 * degree-colder case depend on which of those three a later reader assumed, and
 * the way it fails is to reach the label as a direction with a zero magnitude —
 * "0° colder than at this time yesterday", the one sentence FR-004 exists to
 * prevent (005 data-model §2).
 *
 * The difference is rounded **once, at the end**, never by rounding the two
 * temperatures first. 39.4 and 38.6 both display as 39° in the panel, yet differ
 * by 0.8 — a whole degree. Rounding the operands gives 0 and the wrong sentence;
 * rounding the difference is what makes SC-003 true.
 *
 * Says nothing about provenance, and must not: both temperatures are the pinned
 * model's output rather than measurements (research R2/R3, FR-020).
 *
 * @param {unknown} current a CurrentConditions, or anything
 * @returns {{direction: 'warmer'|'colder'|'same', degrees: number} | null}
 *   null when either temperature is unusable. `degrees` is a non-negative
 *   integer, and is 0 if and only if `direction` is 'same'.
 */
export function temperatureComparison(current) {
  const now = current?.temperature;
  const before = current?.previousTemperature;

  if (!isFiniteNumber(now) || !isFiniteNumber(before)) return null;

  const delta = now - before;
  const degrees = Math.round(Math.abs(delta));

  // Below half a degree the panel's own digits cannot show the difference, so
  // claiming one would assert a precision the page does not display (FR-004).
  if (degrees === 0) return { direction: 'same', degrees: 0 };

  return { direction: delta > 0 ? 'warmer' : 'colder', degrees };
}

/**
 * The two conditions whose sprite genuinely differs after dark.
 *
 * Rain, snow, fog, overcast and thunder read identically at night and reuse
 * their existing sprites — the page has no separate night artwork for them and
 * does not need any (research R5).
 */
const NIGHT_VARIANTS = new Set(['clear', 'partly-cloudy']);

/**
 * The sprite the panel should show.
 *
 * Deliberately lives here rather than in `weather-codes.js`: that module's
 * mapping is shared with the forecast bar, the daily detail and the hourly
 * strip, every one of which must keep its daytime sprite. Night is a property
 * of *this panel*, applied on top of the shared condition.
 *
 * @param {{category?: unknown, spriteId?: unknown}} condition from conditionFromCode
 * @param {boolean | null} isDay
 * @returns {string} a sprite id
 */
export function spriteForCurrent(condition, isDay) {
  const spriteId = condition?.spriteId;
  if (typeof spriteId !== 'string' || spriteId === '') return 'weather-unknown';

  // `isDay === false`, never `!isDay`. Three states arrive here, not two: null
  // means the source did not say, and FR-015 requires that to fall back to the
  // daytime sprite. `!null` is true, which would hang a moon over every
  // reading whose daylight flag went missing — including, invisibly, every
  // reading at noon.
  if (isDay === false && NIGHT_VARIANTS.has(condition?.category)) {
    return `${spriteId}-night`;
  }

  return spriteId;
}
