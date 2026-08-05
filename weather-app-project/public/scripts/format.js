/**
 * Display formatting.
 *
 * Pure module: imports nothing, touches no DOM, never throws.
 *
 * Dates are treated as *calendar dates*, never as instants. The API hands us
 * days already bucketed into Tata's local calendar, so re-interpreting them
 * against the visitor's timezone would slide the whole week by a day for
 * anyone outside Central European Time.
 */

/** Shown wherever a value is missing. An en dash, not a hyphen. */
export const NO_VALUE = '–';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DDTHH:MM`, optionally with seconds. Hours and minutes are range-checked here. */
const ISO_LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:\d{2})?$/;

/** A bare `HH:MM`, as `normalizeForecast` stores sunrise and sunset. */
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 8-point compass, indexed by 45-degree sector. See research R4. */
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Parse `YYYY-MM-DD` as UTC midnight, rejecting dates that do not exist.
 * @returns {Date | null}
 */
function parseCalendarDate(value) {
  if (typeof value !== 'string') return null;

  const match = ISO_DATE.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day));

  // Date.UTC silently rolls over impossible dates (2026-02-30 -> 2026-03-02),
  // so verify the parts survived the round trip.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

/**
 * Short English weekday, e.g. "Fri".
 * @param {unknown} isoDate `YYYY-MM-DD`
 * @returns {string} `NO_VALUE` when the date is unusable
 */
export function weekdayLabel(isoDate) {
  const date = parseCalendarDate(isoDate);
  return date ? WEEKDAYS[date.getUTCDay()] : NO_VALUE;
}

/**
 * Short display date, e.g. "31 Jul".
 * @param {unknown} isoDate `YYYY-MM-DD`
 * @returns {string} `NO_VALUE` when the date is unusable
 */
export function dateLabel(isoDate) {
  const date = parseCalendarDate(isoDate);
  if (!date) return NO_VALUE;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/**
 * Whole-degree Celsius with a degree sign and no unit letter, e.g. "28°",
 * "-12°". Celsius is fixed by FR-004, so there is no unit to disambiguate.
 *
 * Rounds half away from zero — `Math.round(-11.5)` is `-11` in JavaScript,
 * which would read as a full degree warmer than forecast.
 *
 * @param {unknown} celsius
 * @returns {string} `NO_VALUE` when the value is missing or unusable
 */
export function temperatureLabel(celsius) {
  if (typeof celsius !== 'number' || !Number.isFinite(celsius)) {
    return NO_VALUE;
  }
  const rounded = Math.sign(celsius) * Math.round(Math.abs(celsius));
  // Math.sign(-0.4) * Math.round(0.4) is -0; normalise so it renders as "0°".
  return `${rounded === 0 ? 0 : rounded}°`;
}

/**
 * The panel's comparison sentence, e.g. "3° colder than at this time yesterday".
 *
 * "at this time yesterday", not "than yesterday". The shorter form reads as a
 * comparison against the day as a whole — its high, or its general character —
 * which is a different and unsupported claim (005 FR-003).
 *
 * Says nothing about provenance: not "measured", not "observed", not "actual".
 * The previous day's value is the pinned model's hindcast rather than a reading
 * from an instrument, and so is the present one (005 research R2/R3, FR-020).
 *
 * The one formatter in this file that returns `null` instead of `NO_VALUE`.
 * Every other one fills a labelled cell that must not collapse to nothing; this
 * one's absence removes an element rather than emptying it, because FR-005
 * forbids a placeholder, a dash, or a reserved gap where the line would be.
 *
 * @param {unknown} comparison from `temperatureComparison`
 * @returns {string | null} null passes straight through, so the caller has one
 *   absence check rather than two
 */
export function comparisonLabel(comparison) {
  const direction = comparison?.direction;
  const degrees = comparison?.degrees;

  // Enforced rather than assumed: `degrees === 0` iff `direction === 'same'` is
  // the invariant that keeps "0° warmer" unreachable (005 data-model §2).
  if (direction === 'same') {
    return degrees === 0 ? 'About the same as at this time yesterday' : null;
  }

  if (direction !== 'warmer' && direction !== 'colder') return null;
  if (!isUsableNumber(degrees) || !Number.isInteger(degrees) || degrees <= 0) return null;

  return `${degrees}° ${direction} than at this time yesterday`;
}

/**
 * Relative freshness for the FR-013 stamp, e.g. "Updated 5 minutes ago".
 *
 * @param {unknown} fetchedAtMs epoch ms
 * @param {number} [nowMs]
 * @returns {string} always a string; never throws
 */
export function lastUpdatedLabel(fetchedAtMs, nowMs = Date.now()) {
  if (typeof fetchedAtMs !== 'number' || !Number.isFinite(fetchedAtMs)) {
    return 'Update time unknown';
  }

  // Clamp: a slightly skewed client clock should read "just now", not a
  // negative duration.
  const elapsed = Math.max(0, nowMs - fetchedAtMs);

  if (elapsed < MINUTE_MS) return 'Updated just now';

  if (elapsed < HOUR_MS) {
    const minutes = Math.floor(elapsed / MINUTE_MS);
    return `Updated ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  }

  if (elapsed < DAY_MS) {
    const hours = Math.floor(elapsed / HOUR_MS);
    return `Updated ${hours} hour${hours === 1 ? '' : 's'} ago`;
  }

  const days = Math.floor(elapsed / DAY_MS);
  return days === 1 ? 'Updated yesterday' : `Updated ${days} days ago`;
}

/**
 * Is this a number we can render?
 *
 * Note what this deliberately does NOT do: treat 0 as absent. A 0% chance of
 * rain and a 0 mm total are forecasts, not gaps, and showing them as "–" would
 * tell the visitor we know nothing when in fact we know it will be dry.
 */
function isUsableNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Round to one decimal and drop a trailing ".0" — 2.4 stays "2.4", 12.0 becomes "12". */
function trim1(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Whole-number percentage, e.g. "60%". Zero renders as "0%".
 * @returns {string} `NO_VALUE` when the value is missing or unusable
 */
export function percentLabel(value) {
  return isUsableNumber(value) ? `${Math.round(value)}%` : NO_VALUE;
}

/**
 * Precipitation in millimetres, e.g. "2.4 mm", "12 mm", "0 mm".
 * @returns {string} `NO_VALUE` when the value is missing or unusable
 */
export function precipitationLabel(mm) {
  return isUsableNumber(mm) ? `${trim1(mm)} mm` : NO_VALUE;
}

/**
 * Wind speed rounded to whole km/h, e.g. "14 km/h". Calm renders as "0 km/h".
 * @returns {string} `NO_VALUE` when the value is missing or unusable
 */
export function windSpeedLabel(kmh) {
  return isUsableNumber(kmh) ? `${Math.round(kmh)} km/h` : NO_VALUE;
}

/**
 * Degrees to an 8-point compass label, e.g. 150 -> "SE", 360 -> "N".
 *
 * Eight points rather than sixteen: two characters stay legible in the pixel
 * table, and "NNW" is false precision for a whole-day dominant direction.
 *
 * @returns {string} `NO_VALUE` when the value is missing or unusable
 */
export function windDirectionLabel(degrees) {
  if (!isUsableNumber(degrees)) return NO_VALUE;
  // Double modulo so a negative bearing still lands in 0–7.
  const sector = ((Math.round(degrees / 45) % 8) + 8) % 8;
  return COMPASS[sector];
}

/**
 * UV index, e.g. "6.7". Unitless by design — the label carries the meaning,
 * and the provider returns an empty unit string.
 *
 * @returns {string} `NO_VALUE` when the value is missing or unusable
 */
export function uvIndexLabel(value) {
  return isUsableNumber(value) ? trim1(value) : NO_VALUE;
}

/**
 * Local `HH:MM`, from either an ISO local datetime ("2026-07-31T05:22") or an
 * already-reduced clock time ("05:22").
 *
 * Slices rather than parses, and that is the whole point. The API returns
 * sunrise and sunset already converted to Tata local time with no offset
 * suffix, so constructing a Date would re-interpret them against the visitor's
 * timezone and shift the displayed time by hours outside Central European
 * Time. The date part is still validated so an impossible date is rejected
 * rather than silently yielding a plausible-looking time.
 *
 * Both input forms are accepted because the value crosses a module seam:
 * `normalizeForecast` stores the reduced `HH:MM` (data-model §1), while the
 * raw provider form is what arrives off the wire. Accepting only one meant a
 * value that survived every unit test rendered as "–" once the two layers were
 * composed.
 *
 * @param {unknown} value
 * @returns {string} `NO_VALUE` when the input is not a usable local time
 */
export function clockLabel(value) {
  if (typeof value !== 'string') return NO_VALUE;
  if (CLOCK_TIME.test(value)) return value;
  if (!ISO_LOCAL_DATETIME.test(value)) return NO_VALUE;
  if (!parseCalendarDate(value.slice(0, 10))) return NO_VALUE;
  return value.slice(11, 16);
}
