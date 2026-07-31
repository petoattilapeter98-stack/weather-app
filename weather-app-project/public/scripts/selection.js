/**
 * Which day is being inspected.
 *
 * Pure module: imports nothing, touches no DOM, never throws.
 *
 * This exists so the one branching rule in the feature — keep the visitor's
 * chosen day across a data refresh, but fall back when it has rolled out of
 * the set — is testable. `main.js` is orchestration only and holds no logic of
 * its own, so the rule would otherwise be untested.
 */

/** A usable day is an object carrying a non-empty string date. */
function dateOf(day) {
  return day && typeof day === 'object' && typeof day.date === 'string' && day.date
    ? day.date
    : null;
}

/**
 * The date that should be selected.
 *
 * Total function. Whatever it is handed, it returns either `null` or a date
 * that is genuinely present in `days` — it never names a day that is not on
 * offer, which is what stops a stale selection surviving a day rollover.
 *
 * Deliberately indifferent to `isAvailable`: a day with no forecast is still
 * selectable and shows an explanatory message (FR-011), so it is a valid
 * target here.
 *
 * @param {Array<{date: string}>} days the days currently on offer
 * @param {string | null} [previousDate] the visitor's current selection, if any
 * @returns {string | null}
 */
export function resolveSelectedDate(days, previousDate) {
  if (!Array.isArray(days)) return null;

  const available = days.map(dateOf).filter((date) => date !== null);
  if (available.length === 0) return null;

  // FR-015: hold the visitor's choice steady across a refresh...
  if (typeof previousDate === 'string' && available.includes(previousDate)) {
    return previousDate;
  }

  // ...but when it is gone, fall back to the current day rather than to
  // nothing, so a table is always showing (FR-004).
  return available[0];
}
