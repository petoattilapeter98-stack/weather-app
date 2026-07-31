/**
 * WMO weather code -> sprite category + English label.
 *
 * Eight categories, per research.md R3. The finer WMO gradations (light vs
 * heavy drizzle, and so on) survive in the label; they are deliberately not
 * given their own sprites because pixel art cannot express that distinction
 * legibly.
 *
 * Pure module: imports nothing, touches no DOM, never throws.
 */

export const CATEGORIES = Object.freeze([
  'clear',
  'partly-cloudy',
  'cloudy',
  'fog',
  'rain',
  'snow',
  'thunderstorm',
  'unknown'
]);

const UNKNOWN = Object.freeze({
  category: 'unknown',
  label: 'Unknown',
  spriteId: 'weather-unknown'
});

/** WMO code -> [category, label] */
const CODE_TABLE = new Map([
  [0, ['clear', 'Clear sky']],
  [1, ['partly-cloudy', 'Mainly clear']],
  [2, ['partly-cloudy', 'Partly cloudy']],
  [3, ['cloudy', 'Overcast']],
  [45, ['fog', 'Fog']],
  [48, ['fog', 'Rime fog']],
  [51, ['rain', 'Light drizzle']],
  [53, ['rain', 'Drizzle']],
  [55, ['rain', 'Heavy drizzle']],
  [56, ['rain', 'Freezing drizzle']],
  [57, ['rain', 'Heavy freezing drizzle']],
  [61, ['rain', 'Light rain']],
  [63, ['rain', 'Rain']],
  [65, ['rain', 'Heavy rain']],
  [66, ['rain', 'Freezing rain']],
  [67, ['rain', 'Heavy freezing rain']],
  [71, ['snow', 'Light snow']],
  [73, ['snow', 'Snow']],
  [75, ['snow', 'Heavy snow']],
  [77, ['snow', 'Snow grains']],
  [80, ['rain', 'Light showers']],
  [81, ['rain', 'Showers']],
  [82, ['rain', 'Violent showers']],
  [85, ['snow', 'Snow showers']],
  [86, ['snow', 'Heavy snow showers']],
  [95, ['thunderstorm', 'Thunderstorm']],
  [96, ['thunderstorm', 'Thunderstorm with hail']],
  [99, ['thunderstorm', 'Thunderstorm with heavy hail']]
]);

/** Pre-built so every call returns a stable, frozen object. */
const CONDITIONS = new Map(
  [...CODE_TABLE].map(([code, [category, label]]) => [
    code,
    Object.freeze({ category, label, spriteId: `weather-${category}` })
  ])
);

/**
 * Resolve a WMO weather code to a condition.
 *
 * Total function: any input at all — including null, NaN, strings, and codes
 * outside the WMO table — yields a valid condition. Never throws. This is what
 * guarantees FR-011's fallback can never produce a broken sprite reference.
 *
 * @param {unknown} wmoCode
 * @returns {{ category: string, label: string, spriteId: string }}
 */
export function conditionFromCode(wmoCode) {
  if (typeof wmoCode !== 'number' || !Number.isInteger(wmoCode)) {
    return UNKNOWN;
  }
  return CONDITIONS.get(wmoCode) ?? UNKNOWN;
}
