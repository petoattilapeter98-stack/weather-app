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
