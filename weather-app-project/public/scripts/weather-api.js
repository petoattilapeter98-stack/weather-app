/**
 * Open-Meteo forecast retrieval and normalisation.
 *
 * `normalizeForecast` is pure and exported separately so the padding,
 * truncation, and malformed-payload rules can be tested against fixtures with
 * no network. `fetchForecast` is the thin impure wrapper around it.
 *
 * Contract: specs/001-tata-weather-forecast/contracts/open-meteo-forecast.md
 */

import { conditionFromCode } from './weather-codes.js';

/** Fixed location: Tata, Hungary. See research.md R2. */
export const FORECAST_URL =
  'https://api.open-meteo.com/v1/forecast' +
  '?latitude=47.65289' +
  '&longitude=18.31838' +
  // Twelve daily fields in one request. Every detail value is a *daily*
  // field, verified live against the endpoint on 2026-07-31, so selecting a
  // day later costs no second call (FR-010, Constitution IV).
  '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
  ',apparent_temperature_max,apparent_temperature_min' +
  ',precipitation_probability_max,precipitation_sum' +
  ',wind_speed_10m_max,wind_direction_10m_dominant' +
  ',uv_index_max,sunrise,sunset' +
  // Nine hourly fields on the same request, verified live against the endpoint
  // on 2026-08-03. Two things ride on them being *here* rather than in a second
  // call: the request count stays at one (FR-014, Constitution IV), and the
  // host stays the single origin the deployed CSP permits — a different host
  // would pass every local test and fail silently in production (DC-001).
  '&hourly=weather_code,temperature_2m,apparent_temperature' +
  ',precipitation_probability,precipitation' +
  ',wind_speed_10m,wind_direction_10m' +
  ',relative_humidity_2m,uv_index' +
  // Eight current fields on the same request, verified live against the endpoint
  // on 2026-08-04. Same reasoning as the hourly block above: the request count
  // stays at one (FR-007, FR-008, Constitution IV) and the host stays the single
  // origin the deployed CSP permits (DC-001).
  //
  // Deliberately no `precipitation_probability`, which the endpoint *does* offer
  // here. A probability is a forecast quantity whatever block it ships in, and
  // FR-013 forbids forecast values in a panel labelled as observed conditions
  // (research R4). Measured `precipitation` answers the same question in the
  // present tense: right now it is either raining or it is not.
  '&current=weather_code,temperature_2m,apparent_temperature' +
  ',relative_humidity_2m,precipitation' +
  ',wind_speed_10m,wind_direction_10m,is_day' +
  '&timezone=Europe%2FBudapest' +
  '&forecast_days=7' +
  // Pinned deliberately. Without `models=`, Open-Meteo serves its `best_match`
  // auto-selection, which at this location runs +2.9 °C warm overnight — it
  // reported 30 °C at 04:00 against an observed 22 °C, and sat above every one
  // of its own candidate models (research R9).
  //
  // Not `icon_seamless` or `ecmwf_ifs025`, which score better on temperature:
  // both return `uv_index` as null for every hour, because UV is not
  // model-derived and the provider only attaches it to some models. Pinning
  // either would silently empty the UV row in both detail panels (002 FR-007,
  // 003 FR-007). `gfs_seamless` is the most accurate model that still returns
  // every field this URL asks for.
  //
  // This parameter is request-level, so it governs the `current=` block too —
  // which made it 004's one blocking unknown. Verified live 2026-08-04: the
  // pinned model returns a complete current block with all eight fields
  // populated, 0.2 °C from the unpinned default on the headline temperature
  // (004 research R1/R3). The pin stays.
  '&models=gfs_seamless';

export const FORECAST_DAYS = 7;
export const REQUEST_TIMEOUT_MS = 10_000;

const LOCATION_NAME = 'Tata, Hungary';
const SOURCE_NAME = 'Open-Meteo';
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** `YYYY-MM-DDTHH:MM`, seconds optional. Hours and minutes are range-checked. */
const ISO_LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:\d{2})?$/;

/**
 * A failure the visitor may be shown. The message is deliberately generic;
 * provider detail lives in `cause` for the console only (FR-009).
 */
export class ForecastError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'ForecastError';
  }
}

const GENERIC_MESSAGE = "We couldn't load the forecast right now.";

function failed(cause) {
  return new ForecastError(GENERIC_MESSAGE, cause === undefined ? undefined : { cause });
}

/**
 * `YYYY-MM-DD` -> UTC epoch ms, or null when the date is unusable.
 *
 * Duplicated rather than imported from format.js: the module contract keeps
 * weather-api dependent on weather-codes alone, and a ten-line date guard is
 * cheaper than the coupling (Constitution V).
 */
function toUtcMs(value) {
  if (typeof value !== 'string') return null;

  const match = ISO_DATE.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return ms;
}

function toIsoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Array element at `index`, or undefined — tolerates short parallel arrays. */
function elementAt(array, index) {
  return Array.isArray(array) ? array[index] : undefined;
}

function numberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * `YYYY-MM-DDTHH:MM` -> `HH:MM`, or null.
 *
 * Sliced, never parsed into a Date: `timezone=Europe/Budapest` means the
 * provider already converted these to Tata local time and returns them with no
 * offset suffix, so building a Date would re-interpret them in the visitor's
 * zone. Duplicated rather than imported from format.js for the same reason
 * `toUtcMs` is — this module depends on weather-codes alone.
 */
function clockOrNull(value) {
  return typeof value === 'string' && ISO_LOCAL_DATETIME.test(value)
    ? value.slice(11, 16)
    : null;
}

/**
 * `YYYY-MM-DDTHH:MM` kept whole, or null.
 *
 * Unlike `clockOrNull` above, this deliberately does *not* slice the date off.
 * The observation's age is computed from it (current.js), and an observation
 * stamped 23:50 read at 00:05 is fifteen minutes old, not twenty-three hours
 * and forty-five minutes old. The date is the only thing separating those two
 * readings, and dropping it here would make the bug invisible except in the ten
 * minutes either side of midnight (data-model §1).
 */
function datetimeOrNull(value) {
  return typeof value === 'string' && ISO_LOCAL_DATETIME.test(value) ? value : null;
}

/**
 * The provider's `is_day` as a tri-state.
 *
 * Three states, not two: "it is night" and "the source did not say" drive
 * different sprite choices (FR-015). Collapsing the second into `false` would
 * hang a moon over the panel every time the field went missing.
 */
function dayFlagOrNull(value) {
  if (value === 1) return true;
  if (value === 0) return false;
  return null;
}

/** The nine detail keys, all null. Placeholder days and detail-free payloads share this shape. */
function emptyDetail() {
  return {
    apparentMax: null,
    apparentMin: null,
    precipChance: null,
    precipAmount: null,
    windSpeedMax: null,
    windDirection: null,
    uvIndexMax: null,
    sunrise: null,
    sunset: null
  };
}

/**
 * The nine FR-007 values for one day.
 *
 * Each field is normalised independently: a value the provider omitted, sent
 * as null, or sent as a non-number becomes null for that field alone. It never
 * fails the day and never fails the request. A genuine 0 — no rain forecast,
 * calm wind, due north — is preserved as 0, which `numberOrNull` already gets
 * right and which the whole feature depends on.
 */
function detailFrom(daily, index) {
  return {
    apparentMax: numberOrNull(elementAt(daily.apparent_temperature_max, index)),
    apparentMin: numberOrNull(elementAt(daily.apparent_temperature_min, index)),
    precipChance: numberOrNull(elementAt(daily.precipitation_probability_max, index)),
    precipAmount: numberOrNull(elementAt(daily.precipitation_sum, index)),
    windSpeedMax: numberOrNull(elementAt(daily.wind_speed_10m_max, index)),
    windDirection: numberOrNull(elementAt(daily.wind_direction_10m_dominant, index)),
    uvIndexMax: numberOrNull(elementAt(daily.uv_index_max, index)),
    sunrise: clockOrNull(elementAt(daily.sunrise, index)),
    sunset: clockOrNull(elementAt(daily.sunset, index))
  };
}

/**
 * The nine FR-007 values for one hour, plus its time and condition.
 *
 * Same per-field discipline as `detailFrom`: a value the provider omitted, sent
 * as null, or sent as a non-number becomes null for that field alone, and a
 * genuine 0 — dry, calm, dark — is preserved as 0.
 */
function hourlyFrom(hourly, index, time) {
  return {
    time,
    condition: conditionFromCode(elementAt(hourly.weather_code, index)),
    temperature: numberOrNull(elementAt(hourly.temperature_2m, index)),
    apparent: numberOrNull(elementAt(hourly.apparent_temperature, index)),
    precipChance: numberOrNull(elementAt(hourly.precipitation_probability, index)),
    precipAmount: numberOrNull(elementAt(hourly.precipitation, index)),
    windSpeed: numberOrNull(elementAt(hourly.wind_speed_10m, index)),
    windDirection: numberOrNull(elementAt(hourly.wind_direction_10m, index)),
    humidity: numberOrNull(elementAt(hourly.relative_humidity_2m, index)),
    uvIndex: numberOrNull(elementAt(hourly.uv_index, index))
  };
}

/**
 * The eight FR-002 values for the present moment, plus its time and condition.
 *
 * Same per-field discipline as `detailFrom` and `hourlyFrom`: a value the
 * provider omitted, sent as null, or sent as a non-number becomes null for that
 * field alone, and a genuine 0 — dry, calm, freezing — is preserved as 0.
 *
 * Returns null for an unusable block rather than throwing. A payload with good
 * `daily` and no usable `current` is a success with no panel, never a failed
 * request (FR-010, FR-012, research R10) — the same rule `hoursByDate` follows.
 *
 * Note what this does *not* decide: whether the panel is worth showing. A
 * reading whose temperature is null still produces an object here; omitting the
 * panel is the render layer's call (data-model §7).
 */
function currentFrom(current) {
  if (!current || typeof current !== 'object' || Array.isArray(current)) {
    return null;
  }

  return {
    time: datetimeOrNull(current.time),
    condition: conditionFromCode(current.weather_code),
    isDay: dayFlagOrNull(current.is_day),
    temperature: numberOrNull(current.temperature_2m),
    apparent: numberOrNull(current.apparent_temperature),
    windSpeed: numberOrNull(current.wind_speed_10m),
    windDirection: numberOrNull(current.wind_direction_10m),
    precipitation: numberOrNull(current.precipitation),
    humidity: numberOrNull(current.relative_humidity_2m)
  };
}

/**
 * Group a flat `hourly` block into `YYYY-MM-DD` -> HourlyForecast[].
 *
 * The provider sends one flat 168-element array per field, not a per-day
 * nesting, so the hours have to be attributed to days here.
 *
 * Grouped by date prefix rather than sliced into fixed 24-hour windows, and
 * that distinction matters twice. It survives a short or gappy first day, where
 * slicing would misalign every day after it. And it makes the 23-vs-24-vs-25
 * question moot: a day gets exactly the hours the provider labelled with its
 * date, whatever the count (FR-024, research R2/R3).
 *
 * Never fails. An unusable block yields an empty map, which leaves every day
 * with `hours: []` and the daily table working (FR-017).
 */
function hoursByDate(hourly) {
  const byDate = new Map();

  if (!hourly || typeof hourly !== 'object' || !Array.isArray(hourly.time)) {
    return byDate;
  }

  hourly.time.forEach((value, index) => {
    // Sliced, never parsed. `timezone=` means the provider already shifted these
    // into its own fixed offset and dropped the suffix, so building a Date would
    // re-interpret them in the visitor's zone — the same trap documented for
    // sunrise and sunset above.
    if (typeof value !== 'string' || !ISO_LOCAL_DATETIME.test(value)) return;

    const date = value.slice(0, 10);
    if (toUtcMs(date) === null) return;

    const list = byDate.get(date);
    const hour = hourlyFrom(hourly, index, value.slice(11, 16));

    if (list) list.push(hour);
    else byDate.set(date, [hour]);
  });

  return byDate;
}

function placeholderDay(date, isToday) {
  return {
    date,
    isToday,
    condition: conditionFromCode(null),
    tempMax: null,
    tempMin: null,
    isAvailable: false,
    detail: emptyDetail(),
    hours: []
  };
}

/**
 * Raw Open-Meteo JSON -> ForecastSet of exactly seven days.
 *
 * Pure. Throws ForecastError when the payload is unusable; otherwise always
 * returns seven days, padding short payloads and filling gaps with
 * placeholders so the layout and the "7 days" promise both hold.
 *
 * @param {unknown} rawJson
 * @param {number} fetchedAtMs
 */
export function normalizeForecast(rawJson, fetchedAtMs) {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw failed();
  }

  if (rawJson.error === true) {
    throw failed(new Error(String(rawJson.reason ?? 'provider reported an error')));
  }

  const daily = rawJson.daily;
  if (
    !daily ||
    typeof daily !== 'object' ||
    !Array.isArray(daily.time) ||
    daily.time.length === 0
  ) {
    throw failed(new Error('payload has no daily.time array'));
  }

  const startMs = toUtcMs(daily.time[0]);
  if (startMs === null) {
    throw failed(new Error('payload has an unparseable first date'));
  }

  // Index the days the provider actually sent, then walk seven consecutive
  // dates forward. This single loop handles all three shape problems at once:
  // short payloads pad, long ones truncate, and gaps become placeholders.
  const indexByDate = new Map();
  daily.time.forEach((value, index) => {
    if (typeof value === 'string' && !indexByDate.has(value)) {
      indexByDate.set(value, index);
    }
  });

  // Hourly is optional throughout: a payload with usable `daily` and unusable
  // `hourly` is a success, not a failure (FR-017).
  const hourlyByDate = hoursByDate(rawJson.hourly);

  const days = [];
  for (let offset = 0; offset < FORECAST_DAYS; offset += 1) {
    const date = toIsoDate(startMs + offset * DAY_MS);
    const isToday = offset === 0;
    const index = indexByDate.get(date);

    if (index === undefined) {
      days.push(placeholderDay(date, isToday));
      continue;
    }

    days.push({
      date,
      isToday,
      condition: conditionFromCode(elementAt(daily.weather_code, index)),
      tempMax: numberOrNull(elementAt(daily.temperature_2m_max, index)),
      tempMin: numberOrNull(elementAt(daily.temperature_2m_min, index)),
      isAvailable: true,
      detail: detailFrom(daily, index),
      // Always an array, never undefined, so no consumer needs a guard.
      hours: hourlyByDate.get(date) ?? []
    });
  }

  return {
    location: LOCATION_NAME,
    sourceName: SOURCE_NAME,
    fetchedAt: fetchedAtMs,
    // The offset the provider labelled its hourly times with. Kept so "now" can
    // be computed in the same frame as the labels rather than in the visitor's
    // timezone (data-model §3). 004 is its second consumer: without it the
    // observation's age cannot be computed at all.
    utcOffsetSeconds: numberOrNull(rawJson.utc_offset_seconds),
    // Optional throughout, exactly like `hourly`. Null renders the page as it
    // stood before this feature (FR-010, FR-012).
    current: currentFrom(rawJson.current),
    days
  };
}

/**
 * Fetch and normalise the forecast for Tata.
 *
 * No custom headers: none are needed, and adding any would trigger a CORS
 * preflight for no benefit.
 *
 * @returns {Promise<object>} a ForecastSet
 * @throws {ForecastError} on any network, HTTP, or payload failure
 */
export async function fetchForecast({
  fetchImpl = globalThis.fetch,
  nowMs = Date.now(),
  timeoutMs = REQUEST_TIMEOUT_MS
} = {}) {
  let response;
  try {
    response = await fetchImpl(FORECAST_URL, {
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (cause) {
    // Offline, DNS failure, or the 10s timeout firing.
    throw failed(cause);
  }

  if (!response.ok) {
    throw failed(new Error(`HTTP ${response.status}`));
  }

  let json;
  try {
    json = await response.json();
  } catch (cause) {
    throw failed(cause);
  }

  return normalizeForecast(json, nowMs);
}
