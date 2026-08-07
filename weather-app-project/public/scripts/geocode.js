/**
 * Open-Meteo place search, and the normalisation of its results.
 *
 * `normalizeSearch` is pure and exported separately so the "nothing found"
 * rule, the per-record discipline and the malformed-payload cases can be tested
 * against fixtures with no network. `searchPlaces` is the thin impure wrapper.
 *
 * A separate module from weather-api.js rather than a function inside it: this
 * calls a **different host** with a different contract and a different failure
 * vocabulary. That host is the reason this feature needed an infrastructure
 * change at all — the deployed CSP permits one origin and this is the second
 * (DC-001). The local dev server sends no CSP, so nothing here can fail locally
 * for the reason it would fail in production.
 *
 * Contract: specs/006-city-search/contracts/open-meteo-geocoding.md
 */

import { REQUEST_TIMEOUT_MS } from './weather-api.js';

/** FR-007. Applied at the provider rather than by slicing the response. */
export const MAX_RESULTS = 10;

/**
 * FR-004. Two characters excludes an accidental single keystroke while still
 * permitting genuinely short names.
 *
 * The provider agrees independently: `name=a` returns zero results, so this
 * bound costs the visitor nothing it would otherwise have found.
 */
export const MIN_QUERY_LENGTH = 2;

/** Everything but the query itself. `name` is appended by `searchPlaces`. */
export const SEARCH_URL_BASE =
  'https://geocoding-api.open-meteo.com/v1/search' +
  `?count=${MAX_RESULTS}` +
  '&language=en' +
  '&format=json';

/** A usable, non-blank string. */
function textOrNull(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function numberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * One provider record -> Place, or null when it cannot be used.
 *
 * Four fields are required: without a name and country the match cannot be told
 * apart from another (FR-006), and without coordinates it cannot be fetched or
 * identified (FR-015a). The region is optional throughout — the provider omits
 * `admin1` for most small settlements.
 *
 * Everything else the record carries — `id`, `population`, `postcodes` (Zürich
 * alone returns 35), `elevation`, `feature_code`, `country_code`, `timezone`,
 * and the `*_id` fields — is discarded. `id` deliberately so: FR-015a forbids
 * identifying a place by a provider identifier, and keeping it would only
 * invite its use.
 *
 * `timezone` is discarded too, which looks like a loss and is not. The times
 * the page displays come from the *forecast* response, which is asked for
 * `timezone=auto` and reports the offset it used. A second source for the same
 * fact could only ever disagree with the first.
 */
function toPlace(record) {
  if (!record || typeof record !== 'object') return null;

  const name = textOrNull(record.name);
  const country = textOrNull(record.country);
  const latitude = numberOrNull(record.latitude);
  const longitude = numberOrNull(record.longitude);

  if (name === null || country === null || latitude === null || longitude === null) {
    return null;
  }

  return { name, country, region: textOrNull(record.admin1), latitude, longitude };
}

/** No matches, as a value. Frozen so no consumer can push a place onto it. */
const EMPTY = Object.freeze({ status: 'empty', places: Object.freeze([]) });

/** The search could not be completed. Same shape, so every consumer is total. */
const FAILED = Object.freeze({ status: 'failed', places: Object.freeze([]) });

/**
 * Raw geocoding JSON -> SearchResultSet.
 *
 * Pure, and total: never throws, whatever it is handed.
 *
 * **The one thing to get right.** On no match the provider returns HTTP 200
 * with the `results` key *absent entirely* — the body is
 * `{"generationtime_ms":0.19}`, not `{"results":[]}`. Code written to the
 * obvious mental model reads `json.results.length`, throws a `TypeError` on the
 * most ordinary path this feature has, and shows the visitor "search could not
 * be completed" where "no place found" belongs — a bug indistinguishable from a
 * provider outage. Absent and empty MUST mean the same thing here (FR-010,
 * research R2).
 *
 * A list of only malformed records is also `empty` rather than `failed`: the
 * visitor's outcome is identical to a genuine no-match, which is that there is
 * nothing to pick. A `results` that is present but not an array *is* a failure,
 * because the contract does not permit that shape at all.
 *
 * @param {unknown} rawJson
 * @returns {{status: 'ok', places: object[]} | {status: 'empty'|'failed', places: []}}
 */
export function normalizeSearch(rawJson) {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    return FAILED;
  }

  if (rawJson.error === true) return FAILED;

  const { results } = rawJson;
  if (results === undefined || results === null) return EMPTY;
  if (!Array.isArray(results)) return FAILED;

  const places = results.map(toPlace).filter((place) => place !== null);

  // Order is the provider's ranking, never re-sorted; duplicates are never
  // collapsed — two places alike in name and country are both the visitor's to
  // choose between (FR-007, Edge Cases).
  return places.length > 0 ? { status: 'ok', places } : EMPTY;
}

/**
 * Search for places matching a query.
 *
 * Issued only in direct response to a visitor's submission — never on a
 * keystroke, on focus, or on a timer (FR-003, SC-003). No retry on any failure
 * (research R9). No custom headers: none are needed, and adding any would
 * trigger a CORS preflight for no benefit.
 *
 * The three-layer failure ladder is deliberate and load-bearing. Most
 * implementations write two — reject, then `!ok` — and the third is what
 * catches the provider's rate limiting, which arrives as **HTTP 200 with a
 * zero-byte body**: `ok` passes and `json()` throws (research R9).
 *
 * @param {string} query the visitor's raw input
 * @returns {Promise<{status: 'ok'|'empty'|'failed'|'too-short', places: object[]}>}
 */
export async function searchPlaces(
  query,
  { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}
) {
  const trimmed = typeof query === 'string' ? query.trim() : '';

  // Nothing is requested and nothing changes on the page. A distinct status
  // rather than `empty`, because the visitor needs to be told what is needed
  // rather than that their search found nothing (FR-004).
  if (trimmed.length < MIN_QUERY_LENGTH) {
    return { status: 'too-short', places: [] };
  }

  let response;
  try {
    response = await fetchImpl(`${SEARCH_URL_BASE}&name=${encodeURIComponent(trimmed)}`, {
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (cause) {
    // Offline, DNS failure, the 10s timeout firing — or, in production only,
    // the CSP refusing the host (DC-001/DC-002).
    console.warn('[tata-weather] place search unavailable:', cause);
    return FAILED;
  }

  if (!response.ok) {
    console.warn('[tata-weather] place search failed: HTTP', response.status);
    return FAILED;
  }

  let json;
  try {
    json = await response.json();
  } catch (cause) {
    console.warn('[tata-weather] place search returned an unreadable body:', cause);
    return FAILED;
  }

  return normalizeSearch(json);
}
