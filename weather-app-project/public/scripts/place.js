/**
 * The place whose weather is on screen, and the labels derived from it.
 *
 * Pure and dependency-free. Three consumers need these rules — weather-api.js
 * builds a URL from the coordinates, cache.js keys saved copies by them, and
 * render.js writes the labels — so they live here rather than in any one of
 * those, which would make the other two depend on it.
 *
 * Data model: specs/006-city-search/data-model.md §1, §4
 */

/**
 * Tata, Hungary. The place shown on every load, before and independently of
 * any search (FR-002).
 *
 * A literal, never a lookup: no search is issued on load, so a session that
 * never searches costs exactly the requests it cost before this feature
 * (FR-017, SC-010).
 *
 * The coordinates are not approximations of the shipped hard-coded ones — they
 * are the same digits, and they are also exactly what the geocoding service
 * returns for the Hungarian Tata (research R6). That equality is what makes
 * FR-015a work rather than merely sound reasonable: a visitor who searches
 * "Tata", picks Hungary, and lands on the place already on screen computes the
 * same cache key and reuses the same saved copy. Had the two differed in the
 * final decimal, that path would have silently stored a duplicate — a defect
 * that never surfaces as an error, only as a wasted request.
 *
 * `region` is carried because it is a real attribute of the place and the match
 * list shows it (FR-006). It is deliberately absent from `locationLabel` — see
 * there.
 */
export const DEFAULT_PLACE = Object.freeze({
  name: 'Tata',
  country: 'Hungary',
  region: 'Komárom-Esztergom',
  latitude: 47.65289,
  longitude: 18.31838
});

/**
 * The identity of a place, for keeping each one's saved forecast separate.
 *
 * Coordinates, at the precision the forecast request sends them (FR-015a).
 * Deliberately built by the same `String(number)` conversion the URL builder
 * uses, so the key cannot disagree with the data it labels.
 *
 * Not the name, and not name-plus-country: the provider returns 21 distinct
 * places named exactly "Tata", and both "Munich" and "München" as separate
 * records in Germany, so neither is unique (research R3, R4). Not the
 * provider's `id` either — that would introduce a second identity space, and
 * the default place sits outside it, carrying no provider identifier at all.
 *
 * @param {{latitude: number, longitude: number}} place
 * @returns {string} e.g. "47.65289,18.31838"
 */
export function placeKey(place) {
  return `${place.latitude},${place.longitude}`;
}

/**
 * The masthead's location line: "Tata, Hungary", "Tokyo, Japan".
 *
 * **No region, deliberately.** The region is what distinguishes same-named
 * places, and that job belongs to the match list where the visitor is choosing
 * between them (FR-006). Once a place is chosen there is nothing left to
 * disambiguate, and including it here would rewrite the default page's location
 * line from "Tata, Hungary" to "Tata, Komárom-Esztergom, Hungary" — a visible
 * change to a page this feature is required to leave alone until a visitor
 * searches (FR-002, FR-022).
 */
export function locationLabel(place) {
  return `${place.name}, ${place.country}`;
}

/**
 * One match in the search results: "Tata, Komárom-Esztergom, Hungary".
 *
 * Region included where the provider supplies one, so that four settlements
 * called Tata are told apart rather than listed as a bare name repeated
 * (FR-006, SC-002). Where the provider supplies none the country alone does the
 * work, which is still enough to distinguish the common cases.
 */
export function matchLabel(place) {
  return place.region
    ? `${place.name}, ${place.region}, ${place.country}`
    : `${place.name}, ${place.country}`;
}

/**
 * The browser tab title (FR-008a).
 *
 * The tab title matters more than its length suggests: it is how a visitor with
 * many tabs open finds this one again, and a tab reading "Tata Weather" while
 * the page shows Vienna is simply wrong (spec Clarifications).
 */
export function pageTitle(place) {
  return `${place.name} Weather — 7-Day Forecast`;
}

/** The description offered to search engines and link previews (FR-008a). */
export function pageDescription(place) {
  return `The next seven days of weather for ${place.name}, ${place.country}, in retro pixel art.`;
}

/**
 * The timezone label on the observation stamp: "Tata local time".
 *
 * Built from the place name, never from the provider's `timezone_abbreviation`,
 * which is the obvious source and is unusable: it returns "GMT+9", "GMT+10",
 * "GMT" — never "JST" or "AEST" — so the mechanical substitution yields
 * "Observed at 21:15, GMT+9 local time", which reads as a bug (research R5).
 *
 * The place name cannot disagree with the heading directly above it, and it is
 * what a visitor would say aloud.
 */
export function localTimeLabel(place) {
  return `${place.name} local time`;
}
