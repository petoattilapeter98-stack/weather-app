import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeForecast,
  ForecastError,
  forecastUrl,
  FORECAST_DAYS
} from '../public/scripts/weather-api.js';
import { DEFAULT_PLACE, placeKey } from '../public/scripts/place.js';

/**
 * The URL as it is built for the default place.
 *
 * `FORECAST_URL` became `forecastUrl(place)` in 006, but every assertion below
 * about fields, the pinned model, day counts and the absence of credentials is
 * a statement about the *invariant* part of the request, which no place can
 * vary. Deriving the constant here keeps that coverage exactly as it was and
 * confines the change to the coordinates — which the 006 suite at the end of
 * this file covers separately.
 */
const FORECAST_URL = forecastUrl(DEFAULT_PLACE);

const FETCHED_AT = Date.UTC(2026, 6, 31, 10, 0, 0);

/** A well-formed 7-day payload, matching contracts/open-meteo-forecast.md. */
function wellFormedPayload() {
  return {
    daily: {
      time: [
        '2026-07-31',
        '2026-08-01',
        '2026-08-02',
        '2026-08-03',
        '2026-08-04',
        '2026-08-05',
        '2026-08-06'
      ],
      weather_code: [0, 3, 3, 1, 3, 2, 1],
      temperature_2m_max: [39.3, 41.0, 36.8, 37.8, 39.0, 40.3, 38.9],
      temperature_2m_min: [26.2, 27.0, 25.8, 25.2, 25.4, 26.3, 27.3]
    }
  };
}

describe('FORECAST_URL', () => {
  test('pins the Tata coordinates, timezone, fields, and day count', () => {
    const url = new URL(FORECAST_URL);
    assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
    assert.equal(url.searchParams.get('latitude'), '47.65289');
    assert.equal(url.searchParams.get('longitude'), '18.31838');
    // `auto` since 006: the zone follows the coordinates rather than being
    // fixed to Hungary. For the default place it resolves to Europe/Budapest,
    // so nothing the visitor sees on the default page changes (006 FR-009).
    assert.equal(url.searchParams.get('timezone'), 'auto');
    assert.equal(url.searchParams.get('forecast_days'), '7');
    assert.equal(url.searchParams.get('models'), 'gfs_seamless');
    assert.equal(
      url.searchParams.get('daily'),
      'weather_code,temperature_2m_max,temperature_2m_min,' +
        'apparent_temperature_max,apparent_temperature_min,' +
        'precipitation_probability_max,precipitation_sum,' +
        'wind_speed_10m_max,wind_direction_10m_dominant,' +
        'uv_index_max,sunrise,sunset'
    );
  });

  test('requests every detail field as a daily field, in one request (FR-010)', () => {
    // The Constitution IV guarantee: detail rides along with the forecast
    // rather than costing a second call. Verified live 2026-07-31 —
    // contracts/open-meteo-detail-fields.md.
    const daily = new URL(FORECAST_URL).searchParams.get('daily').split(',');
    for (const field of [
      'apparent_temperature_max',
      'apparent_temperature_min',
      'precipitation_probability_max',
      'precipitation_sum',
      'wind_speed_10m_max',
      'wind_direction_10m_dominant',
      'uv_index_max',
      'sunrise',
      'sunset'
    ]) {
      assert.ok(daily.includes(field), `missing daily field: ${field}`);
    }
    assert.equal(daily.length, 12);
    // 003 note: this assertion used to require `hourly` to be absent, guarding
    // 002's "no hourly breakdown" scope boundary. 003 deliberately crosses that
    // boundary, so the guard now checks what still matters — that the nine
    // *daily* detail fields did not migrate to the hourly block, which would
    // break the daily table.
    const hourly = new URL(FORECAST_URL).searchParams.get('hourly') ?? '';
    for (const field of ['uv_index_max', 'sunrise', 'sunset']) {
      assert.ok(!hourly.split(',').includes(field), `${field} must stay a daily field`);
    }
  });

  test('carries no API key or credential', () => {
    assert.doesNotMatch(FORECAST_URL, /key|token|apikey|secret/i);
  });
});

describe('normalizeForecast — the happy path', () => {
  test('produces exactly 7 days', () => {
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    assert.equal(set.days.length, FORECAST_DAYS);
    assert.equal(set.days.length, 7);
  });

  test('carries the requested place and source attribution', () => {
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    // `location: 'Tata, Hungary'` became the Place itself in 006, so every
    // surface that names the city has one source (006 FR-008a, data-model §3).
    assert.deepEqual(set.place, DEFAULT_PLACE);
    assert.equal(set.sourceName, 'Open-Meteo');
    assert.equal(set.fetchedAt, FETCHED_AT);
  });

  test('maps each day to its date, condition, and temperatures', () => {
    const [first] = normalizeForecast(wellFormedPayload(), FETCHED_AT).days;
    assert.equal(first.date, '2026-07-31');
    assert.equal(first.condition.category, 'clear');
    assert.equal(first.tempMax, 39.3);
    assert.equal(first.tempMin, 26.2);
    assert.equal(first.isAvailable, true);
  });

  test('marks only the first day as today', () => {
    const { days } = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    assert.equal(days[0].isToday, true);
    assert.equal(days.filter((day) => day.isToday).length, 1);
  });

  test('keeps days in ascending consecutive order', () => {
    const { days } = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    const dates = days.map((day) => day.date);
    assert.deepEqual(dates, [
      '2026-07-31',
      '2026-08-01',
      '2026-08-02',
      '2026-08-03',
      '2026-08-04',
      '2026-08-05',
      '2026-08-06'
    ]);
  });
});

describe('normalizeForecast — partial and oversized payloads', () => {
  test('pads a short payload to 7 days with unavailable placeholders', () => {
    const raw = wellFormedPayload();
    raw.daily.time = raw.daily.time.slice(0, 3);
    raw.daily.weather_code = raw.daily.weather_code.slice(0, 3);
    raw.daily.temperature_2m_max = raw.daily.temperature_2m_max.slice(0, 3);
    raw.daily.temperature_2m_min = raw.daily.temperature_2m_min.slice(0, 3);

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days.length, 7);
    assert.deepEqual(
      days.map((day) => day.isAvailable),
      [true, true, true, false, false, false, false]
    );
    // Placeholders still carry their calendar date so the layout holds.
    assert.equal(days[6].date, '2026-08-06');
    assert.equal(days[6].tempMax, null);
    assert.equal(days[6].tempMin, null);
    assert.equal(days[6].condition.category, 'unknown');
  });

  test('truncates a payload longer than 7 days', () => {
    const raw = wellFormedPayload();
    raw.daily.time.push('2026-08-07', '2026-08-08');
    raw.daily.weather_code.push(0, 0);
    raw.daily.temperature_2m_max.push(30, 30);
    raw.daily.temperature_2m_min.push(20, 20);

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days.length, 7);
    assert.equal(days.at(-1).date, '2026-08-06');
  });

  test('fills a gap in the date sequence rather than collapsing it', () => {
    const raw = wellFormedPayload();
    // Remove 2026-08-02 entirely, leaving a hole in the middle.
    raw.daily.time.splice(2, 1);
    raw.daily.weather_code.splice(2, 1);
    raw.daily.temperature_2m_max.splice(2, 1);
    raw.daily.temperature_2m_min.splice(2, 1);

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days.length, 7);
    assert.equal(days[2].date, '2026-08-02');
    assert.equal(days[2].isAvailable, false);
    assert.equal(days[3].date, '2026-08-03');
    assert.equal(days[3].isAvailable, true);
  });

  test('handles a parallel array shorter than daily.time', () => {
    const raw = wellFormedPayload();
    raw.daily.temperature_2m_max = raw.daily.temperature_2m_max.slice(0, 4);

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days.length, 7);
    assert.equal(days[3].tempMax, 37.8);
    assert.equal(days[4].tempMax, null);
    // A missing temperature must not wipe out the rest of the day.
    assert.equal(days[4].tempMin, 25.4);
  });
});

describe('normalizeForecast — value handling', () => {
  test('preserves null temperatures as null', () => {
    const raw = wellFormedPayload();
    raw.daily.temperature_2m_max[1] = null;

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days[1].tempMax, null);
    assert.equal(days[1].isAvailable, true, 'a null temperature is not a missing day');
  });

  test('preserves negative temperatures', () => {
    const raw = wellFormedPayload();
    raw.daily.temperature_2m_max[0] = -4.2;
    raw.daily.temperature_2m_min[0] = -11.5;

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days[0].tempMax, -4.2);
    assert.equal(days[0].tempMin, -11.5);
  });

  test('falls back to the unknown condition for an unmapped code', () => {
    const raw = wellFormedPayload();
    raw.daily.weather_code[1] = 999;

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days[1].condition.category, 'unknown');
    assert.equal(days[1].condition.spriteId, 'weather-unknown');
  });

  test('falls back to the unknown condition for a null code', () => {
    const raw = wellFormedPayload();
    raw.daily.weather_code[2] = null;

    const { days } = normalizeForecast(raw, FETCHED_AT);
    assert.equal(days[2].condition.category, 'unknown');
  });
});

describe('normalizeForecast — unusable payloads throw ForecastError', () => {
  const unusable = [
    ['null', null],
    ['undefined', undefined],
    ['a string', 'not json'],
    ['an empty object', {}],
    ['a missing daily block', { latitude: 47.6 }],
    ['daily.time absent', { daily: { weather_code: [0] } }],
    ['daily.time not an array', { daily: { time: '2026-07-31' } }],
    ['daily.time empty', { daily: { time: [] } }],
    ['an unparseable first date', { daily: { time: ['rubbish', '2026-08-01'] } }],
    ['an API error body', { error: true, reason: 'Invalid value for parameter' }]
  ];

  for (const [name, payload] of unusable) {
    test(`${name} throws ForecastError`, () => {
      assert.throws(() => normalizeForecast(payload, FETCHED_AT), ForecastError);
    });
  }

  test('the thrown message is safe to show a visitor', () => {
    try {
      normalizeForecast({ error: true, reason: 'Cannot initialize WeatherVariable' }, FETCHED_AT);
      assert.fail('expected a throw');
    } catch (error) {
      assert.ok(error instanceof ForecastError);
      // Provider internals must never leak into the visitor-facing message.
      assert.doesNotMatch(error.message, /WeatherVariable|Cannot initialize/);
      assert.doesNotMatch(error.message, /\b[45]\d{2}\b/, 'no HTTP status codes');
    }
  });
});

/**
 * A payload carrying all nine detail fields, matching
 * contracts/open-meteo-detail-fields.md. Values are the real ones captured
 * live on 2026-07-31 for day 0.
 */
function detailedPayload() {
  const payload = wellFormedPayload();
  Object.assign(payload.daily, {
    apparent_temperature_max: [38.0, 40.1, 35.9, 36.4, 38.2, 39.5, 37.7],
    apparent_temperature_min: [23.9, 24.8, 23.1, 22.9, 23.4, 24.0, 25.1],
    precipitation_probability_max: [0, 5, 40, 0, 10, 0, 25],
    precipitation_sum: [0.0, 0.0, 2.4, 0.0, 0.3, 0.0, 1.1],
    wind_speed_10m_max: [13.7, 15.2, 22.0, 11.4, 9.8, 18.3, 16.6],
    wind_direction_10m_dominant: [150, 180, 225, 0, 90, 315, 45],
    uv_index_max: [6.7, 7.1, 5.2, 6.9, 7.4, 6.1, 5.8],
    sunrise: [
      '2026-07-31T05:22',
      '2026-08-01T05:23',
      '2026-08-02T05:24',
      '2026-08-03T05:26',
      '2026-08-04T05:27',
      '2026-08-05T05:28',
      '2026-08-06T05:30'
    ],
    sunset: [
      '2026-07-31T20:23',
      '2026-08-01T20:22',
      '2026-08-02T20:20',
      '2026-08-03T20:19',
      '2026-08-04T20:17',
      '2026-08-05T20:16',
      '2026-08-06T20:14'
    ]
  });
  return payload;
}

const DETAIL_KEYS = [
  'apparentMax',
  'apparentMin',
  'precipChance',
  'precipAmount',
  'windSpeedMax',
  'windDirection',
  'uvIndexMax',
  'sunrise',
  'sunset'
];

describe('normalizeForecast — detail extraction (FR-007)', () => {
  test('maps all nine fields onto the first day', () => {
    const [day] = normalizeForecast(detailedPayload(), FETCHED_AT).days;

    assert.deepEqual(day.detail, {
      apparentMax: 38.0,
      apparentMin: 23.9,
      precipChance: 0,
      precipAmount: 0.0,
      windSpeedMax: 13.7,
      windDirection: 150,
      uvIndexMax: 6.7,
      sunrise: '05:22',
      sunset: '20:23'
    });
  });

  test('every day carries a detail object with exactly the nine keys', () => {
    const set = normalizeForecast(detailedPayload(), FETCHED_AT);

    for (const day of set.days) {
      assert.equal(typeof day.detail, 'object');
      assert.notEqual(day.detail, null);
      assert.deepEqual(Object.keys(day.detail).sort(), [...DETAIL_KEYS].sort());
    }
  });

  test('reduces sunrise and sunset to local HH:MM, never re-parsed as instants', () => {
    // The timezone trap: the API already returned Tata local time, so a
    // visitor in Honolulu must still see 05:22 (research R5).
    const original = process.env.TZ;
    try {
      process.env.TZ = 'Pacific/Honolulu';
      const [day] = normalizeForecast(detailedPayload(), FETCHED_AT).days;
      assert.equal(day.detail.sunrise, '05:22');
      process.env.TZ = 'Pacific/Kiritimati';
      const [again] = normalizeForecast(detailedPayload(), FETCHED_AT).days;
      assert.equal(again.detail.sunset, '20:23');
    } finally {
      process.env.TZ = original;
    }
  });

  test('preserves a genuine zero rather than treating it as missing (FR-012)', () => {
    const [day] = normalizeForecast(detailedPayload(), FETCHED_AT).days;

    // 0% chance and 0 mm are real forecasts, not absent data. Conflating
    // them with null is the single most likely bug in this feature.
    assert.equal(day.detail.precipChance, 0);
    assert.equal(day.detail.precipAmount, 0);
    assert.notEqual(day.detail.precipChance, null);
    assert.notEqual(day.detail.precipAmount, null);
  });

  test('a wind direction of exactly 0 degrees survives as 0, not null', () => {
    const set = normalizeForecast(detailedPayload(), FETCHED_AT);
    assert.equal(set.days[3].detail.windDirection, 0);
  });
});

describe('normalizeForecast — detail gaps (FR-012)', () => {
  test('a null inside an otherwise valid array becomes null for that day only', () => {
    const payload = detailedPayload();
    payload.daily.uv_index_max[2] = null;

    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[2].detail.uvIndexMax, null);
    assert.equal(set.days[1].detail.uvIndexMax, 7.1);
    assert.equal(set.days[3].detail.uvIndexMax, 6.9);
    // The rest of the day is unaffected.
    assert.equal(set.days[2].detail.windSpeedMax, 22.0);
    assert.equal(set.days[2].isAvailable, true);
  });

  test('an entirely absent field nulls that key across all days', () => {
    const payload = detailedPayload();
    delete payload.daily.wind_speed_10m_max;

    const set = normalizeForecast(payload, FETCHED_AT);

    for (const day of set.days) {
      assert.equal(day.detail.windSpeedMax, null);
    }
    // and never fails the request
    assert.equal(set.days.length, 7);
  });

  test('non-finite and wrong-typed values become null', () => {
    const payload = detailedPayload();
    payload.daily.apparent_temperature_max = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '35.9',
      {},
      null,
      undefined,
      38.2
    ];

    const set = normalizeForecast(payload, FETCHED_AT);

    for (let index = 0; index < 6; index += 1) {
      assert.equal(set.days[index].detail.apparentMax, null, `day ${index}`);
    }
    assert.equal(set.days[6].detail.apparentMax, 38.2);
  });

  test('a malformed sunrise string becomes null rather than a bad label', () => {
    const payload = detailedPayload();
    payload.daily.sunrise = [
      '2026-07-31',
      'not-a-time',
      '',
      null,
      42,
      '2026-08-05T05:28',
      '2026-08-06T05:30:00'
    ];

    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[0].detail.sunrise, null, 'date only');
    assert.equal(set.days[1].detail.sunrise, null, 'garbage');
    assert.equal(set.days[2].detail.sunrise, null, 'empty');
    assert.equal(set.days[3].detail.sunrise, null, 'null');
    assert.equal(set.days[4].detail.sunrise, null, 'number');
    assert.equal(set.days[5].detail.sunrise, '05:28', 'well formed');
    assert.equal(set.days[6].detail.sunrise, '05:30', 'seconds tolerated');
  });

  test('a payload with no detail fields at all still yields seven usable days', () => {
    // Exactly the 001-era payload — nothing about detail may break it.
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT);

    assert.equal(set.days.length, 7);
    for (const day of set.days) {
      assert.deepEqual(Object.keys(day.detail).sort(), [...DETAIL_KEYS].sort());
      for (const key of DETAIL_KEYS) {
        assert.equal(day.detail[key], null, key);
      }
      assert.equal(day.isAvailable, true, 'detail gaps must not mark a day unavailable');
    }
  });
});

describe('normalizeForecast — placeholder days carry all-null detail', () => {
  test('a gap in daily.time yields a placeholder with nine null values', () => {
    const payload = detailedPayload();
    // Drop the third day entirely, leaving a hole in the sequence.
    for (const key of Object.keys(payload.daily)) {
      payload.daily[key] = payload.daily[key].filter((_, index) => index !== 2);
    }

    const set = normalizeForecast(payload, FETCHED_AT);
    const placeholder = set.days[2];

    assert.equal(placeholder.isAvailable, false);
    assert.equal(placeholder.date, '2026-08-02');
    for (const key of DETAIL_KEYS) {
      assert.equal(placeholder.detail[key], null, key);
    }
  });

  test('a short payload pads with placeholders that still have detail objects', () => {
    const payload = detailedPayload();
    for (const key of Object.keys(payload.daily)) {
      payload.daily[key] = payload.daily[key].slice(0, 3);
    }

    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days.length, 7);
    for (const day of set.days.slice(3)) {
      assert.equal(day.isAvailable, false);
      assert.notEqual(day.detail, null);
      for (const key of DETAIL_KEYS) {
        assert.equal(day.detail[key], null, key);
      }
    }
  });
});

/**
 * A payload carrying the nine hourly fields, matching
 * contracts/open-meteo-hourly-fields.md. 168 entries — 7 days x 24 — in one
 * flat array per field, which is the shape the live endpoint returns.
 */
function hourlyPayload({ days = 7, offset = 7200 } = {}) {
  const payload = detailedPayload();
  const time = [];

  for (let day = 0; day < days; day += 1) {
    const date = payload.daily.time[day];
    for (let hour = 0; hour < 24; hour += 1) {
      time.push(`${date}T${String(hour).padStart(2, '0')}:00`);
    }
  }

  const series = (fn) => time.map((_, index) => fn(index));

  payload.utc_offset_seconds = offset;
  payload.hourly = {
    time,
    weather_code: series((i) => i % 4),
    temperature_2m: series((i) => 20 + (i % 15)),
    apparent_temperature: series((i) => 21 + (i % 15)),
    precipitation_probability: series((i) => i % 101),
    precipitation: series((i) => (i % 5) * 0.5),
    wind_speed_10m: series((i) => i % 30),
    wind_direction_10m: series((i) => (i * 15) % 360),
    relative_humidity_2m: series((i) => 30 + (i % 60)),
    uv_index: series((i) => (i % 9) + 0.5)
  };

  return payload;
}

const HOURLY_KEYS = [
  'time',
  'condition',
  'temperature',
  'apparent',
  'precipChance',
  'precipAmount',
  'windSpeed',
  'windDirection',
  'humidity',
  'uvIndex'
];

describe('FORECAST_URL — hourly parameter (contract: open-meteo-hourly-fields.md)', () => {
  test('requests the nine hourly fields from the same host', () => {
    const url = new URL(FORECAST_URL);

    // DC-001: the deployed CSP permits exactly one outbound origin. A different
    // host here would pass every local test and fail silently in production.
    assert.equal(url.origin, 'https://api.open-meteo.com');
    assert.equal(
      url.searchParams.get('hourly'),
      'weather_code,temperature_2m,apparent_temperature,' +
        'precipitation_probability,precipitation,' +
        'wind_speed_10m,wind_direction_10m,' +
        'relative_humidity_2m,uv_index'
    );
  });

  test('leaves the daily parameter untouched', () => {
    const url = new URL(FORECAST_URL);
    assert.equal(url.searchParams.get('daily').split(',').length, 12);
    assert.equal(url.searchParams.get('forecast_days'), '7');
  });
});

// ---------------------------------------------------------------------------
// Model selection — contract: 001 open-meteo-forecast.md, research R9.
//
// These guard a decision that is invisible in the response shape: every model
// returns the same fields, so a wrong `models=` value produces a payload that
// normalizes perfectly and is simply *incorrect*. Nothing else in this suite
// would catch that.
// ---------------------------------------------------------------------------

describe('FORECAST_URL — model selection (research R9)', () => {
  test('pins a model explicitly rather than taking the provider default', () => {
    // Omitting `models=` selects Open-Meteo's `best_match`, measured at +2.9 °C
    // overnight bias here — the least accurate of the five models tested, and
    // the defect this parameter exists to fix.
    const models = new URL(FORECAST_URL).searchParams.get('models');

    assert.ok(models, '`models=` must be present — its absence selects best_match');
    assert.notEqual(models, 'best_match');
  });

  test('does not use a model that returns uv_index as null', () => {
    // `icon_seamless` and `ecmwf_ifs025` score *better* on temperature, which
    // makes them a standing temptation. Both return `uv_index` null for all 168
    // hours, because UV is not model-derived — the provider sources it
    // separately and attaches it to some models only. Switching to either would
    // empty the UV row in both detail panels (002 FR-007, 003 FR-007) while
    // every other test here still passed.
    const models = new URL(FORECAST_URL).searchParams.get('models').split(',');

    for (const withoutUv of ['icon_seamless', 'ecmwf_ifs025', 'meteofrance_seamless', 'ukmo_seamless']) {
      assert.ok(
        !models.includes(withoutUv),
        `${withoutUv} returns uv_index as null for every hour — see research R9`
      );
    }
  });

  test('requests uv_index, so the model choice above is load-bearing', () => {
    // Ties the two together: if a future change drops uv_index from the request,
    // the constraint above stops meaning anything and should be revisited.
    const url = new URL(FORECAST_URL);
    assert.ok(url.searchParams.get('hourly').split(',').includes('uv_index'));
    assert.ok(url.searchParams.get('daily').split(',').includes('uv_index_max'));
  });
});

describe('normalizeForecast — hourly grouping (FR-002, FR-024)', () => {
  test('attaches each day the hours labelled with its own date', () => {
    const set = normalizeForecast(hourlyPayload(), FETCHED_AT);

    for (const day of set.days) {
      assert.equal(day.hours.length, 24);
      assert.equal(day.hours[0].time, '00:00');
      assert.equal(day.hours[23].time, '23:00');
    }
  });

  test('groups by date prefix rather than by slicing fixed 24s', () => {
    // A short first day is the case that separates the two strategies: slicing
    // would shift every subsequent day by the shortfall (research R3).
    const payload = hourlyPayload();
    payload.hourly.time.splice(0, 20); // day 0 keeps only 20:00-23:00
    for (const key of Object.keys(payload.hourly)) {
      if (key !== 'time') payload.hourly[key].splice(0, 20);
    }

    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[0].hours.length, 4);
    assert.equal(set.days[0].hours[0].time, '20:00');
    // The day that follows must be unaffected — this is the misalignment guard.
    assert.equal(set.days[1].hours.length, 24);
    assert.equal(set.days[1].hours[0].time, '00:00');
  });

  test('reads the hour count rather than assuming 24', () => {
    const payload = hourlyPayload();
    const keep = (value, index) => index % 24 !== 3; // drop 03:00 everywhere
    payload.hourly.time = payload.hourly.time.filter(keep);
    for (const key of Object.keys(payload.hourly)) {
      if (key !== 'time') payload.hourly[key] = payload.hourly[key].filter(keep);
    }

    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[0].hours.length, 23);
    assert.ok(!set.days[0].hours.some((hour) => hour.time === '03:00'));
  });

  test('a day with no matching hours gets an empty array, not undefined', () => {
    const payload = hourlyPayload({ days: 3 });
    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[2].hours.length, 24);
    for (const day of set.days.slice(3)) {
      assert.deepEqual(day.hours, []);
    }
  });

  test('slices the time string and never reinterprets it as an instant', () => {
    const set = normalizeForecast(hourlyPayload(), FETCHED_AT);
    // Parsing would shift these by the visitor's own offset (data-model §1).
    assert.equal(set.days[0].hours[13].time, '13:00');
    assert.equal(set.days[6].hours[7].time, '07:00');
  });
});

describe('normalizeForecast — hourly is optional (FR-017)', () => {
  test('a payload with no hourly key still succeeds', () => {
    const payload = detailedPayload();
    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days.length, FORECAST_DAYS);
    for (const day of set.days) {
      assert.deepEqual(day.hours, []);
      // The daily table must keep working — losing hours must not lose detail.
      assert.equal(day.detail.precipChance, day.detail.precipChance);
      assert.ok(day.detail);
    }
  });

  test('a malformed hourly object does not throw', () => {
    for (const hourly of [null, 'nope', 42, {}, { time: 'not-an-array' }, []]) {
      const payload = detailedPayload();
      payload.hourly = hourly;
      const set = normalizeForecast(payload, FETCHED_AT);
      assert.equal(set.days.length, FORECAST_DAYS);
      assert.deepEqual(set.days[0].hours, []);
    }
  });

  test('placeholder days carry no hours', () => {
    const payload = hourlyPayload();
    payload.daily.time = [payload.daily.time[0], payload.daily.time[6]];
    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[0].isAvailable, true);
    assert.equal(set.days[1].isAvailable, false);
    assert.deepEqual(set.days[1].hours, []);
  });

  test('entries with an unusable timestamp are dropped, not carried as gaps', () => {
    const payload = hourlyPayload();
    payload.hourly.time[5] = null;
    payload.hourly.time[6] = 'quarter past';

    const set = normalizeForecast(payload, FETCHED_AT);

    assert.equal(set.days[0].hours.length, 22);
    assert.ok(set.days[0].hours.every((hour) => /^\d{2}:\d{2}$/.test(hour.time)));
  });
});

describe('normalizeForecast — hourly value handling (FR-016)', () => {
  test('every hour carries all ten keys', () => {
    const set = normalizeForecast(hourlyPayload(), FETCHED_AT);
    const hour = set.days[0].hours[12];

    assert.deepEqual(Object.keys(hour).sort(), [...HOURLY_KEYS].sort());
  });

  test('preserves 0 as a value, never as a gap', () => {
    // The most likely bug in the feature: a dry, calm hour is a forecast, not a
    // hole in the data.
    const payload = hourlyPayload();
    payload.hourly.precipitation[0] = 0;
    payload.hourly.precipitation_probability[0] = 0;
    payload.hourly.wind_speed_10m[0] = 0;
    payload.hourly.wind_direction_10m[0] = 0;
    payload.hourly.uv_index[0] = 0;
    payload.hourly.temperature_2m[0] = 0;

    const hour = normalizeForecast(payload, FETCHED_AT).days[0].hours[0];

    assert.equal(hour.precipAmount, 0);
    assert.equal(hour.precipChance, 0);
    assert.equal(hour.windSpeed, 0);
    assert.equal(hour.windDirection, 0);
    assert.equal(hour.uvIndex, 0);
    assert.equal(hour.temperature, 0);
  });

  test('normalises each field independently to null', () => {
    const payload = hourlyPayload();
    payload.hourly.temperature_2m[0] = null;
    payload.hourly.apparent_temperature[0] = 'warm';
    payload.hourly.humidity = undefined;
    delete payload.hourly.relative_humidity_2m;

    const hour = normalizeForecast(payload, FETCHED_AT).days[0].hours[0];

    assert.equal(hour.temperature, null);
    assert.equal(hour.apparent, null);
    assert.equal(hour.humidity, null);
    // Its neighbours survive — one bad field must not empty the hour.
    assert.equal(hour.precipChance, 0);
    assert.ok(hour.condition);
  });

  test('an unusable weather code still yields a drawable condition', () => {
    const payload = hourlyPayload();
    payload.hourly.weather_code[0] = null;

    const hour = normalizeForecast(payload, FETCHED_AT).days[0].hours[0];

    assert.ok(hour.condition);
    assert.ok(hour.condition.spriteId);
    assert.ok(hour.condition.label);
  });
});

describe('normalizeForecast — utcOffsetSeconds echo (data-model §3)', () => {
  test('echoes the offset the source used to label its times', () => {
    assert.equal(normalizeForecast(hourlyPayload(), FETCHED_AT).utcOffsetSeconds, 7200);
    assert.equal(
      normalizeForecast(hourlyPayload({ offset: 0 }), FETCHED_AT).utcOffsetSeconds,
      0
    );
    assert.equal(
      normalizeForecast(hourlyPayload({ offset: -18000 }), FETCHED_AT).utcOffsetSeconds,
      -18000
    );
  });

  test('is null when the payload omits or mangles it', () => {
    for (const offset of [undefined, null, 'two hours', NaN]) {
      const payload = hourlyPayload();
      payload.utc_offset_seconds = offset;
      assert.equal(normalizeForecast(payload, FETCHED_AT).utcOffsetSeconds, null);
    }
  });
});

// ---------------------------------------------------------------------------
// 004 — current conditions
// ---------------------------------------------------------------------------

/** A well-formed payload carrying a `current` block, per contracts/open-meteo-current.md. */
function currentPayload(overrides = {}) {
  const payload = wellFormedPayload();
  payload.utc_offset_seconds = 7200;
  payload.current = {
    time: '2026-07-31T10:00',
    interval: 900,
    weather_code: 0,
    temperature_2m: 40.2,
    apparent_temperature: 38.5,
    relative_humidity_2m: 13,
    precipitation: 0,
    wind_speed_10m: 9.2,
    wind_direction_10m: 159,
    is_day: 1,
    ...overrides
  };
  return payload;
}

describe('FORECAST_URL — current fields (004 FR-007)', () => {
  test('requests all eight current fields on the same single request', () => {
    const current = new URL(FORECAST_URL).searchParams.get('current').split(',');
    for (const field of [
      'weather_code',
      'temperature_2m',
      'apparent_temperature',
      'relative_humidity_2m',
      'precipitation',
      'wind_speed_10m',
      'wind_direction_10m',
      'is_day'
    ]) {
      assert.ok(current.includes(field), `missing current field: ${field}`);
    }
    assert.equal(current.length, 8);
  });

  test('does not request precipitation_probability as a current value (FR-013)', () => {
    // The endpoint *does* offer it here (research R4). It is excluded because a
    // probability is a forecast quantity whatever block it ships in, and the
    // panel is labelled as observed conditions. Asking for it would be the
    // first step toward showing it.
    const current = new URL(FORECAST_URL).searchParams.get('current').split(',');
    assert.ok(!current.includes('precipitation_probability'));
  });

  test('still asks one host for everything (FR-008, DC-001)', () => {
    const url = new URL(FORECAST_URL);
    assert.equal(url.host, 'api.open-meteo.com');
    // daily, hourly and current all on the one URL — the whole cost argument.
    assert.ok(url.searchParams.get('daily'));
    assert.ok(url.searchParams.get('hourly'));
    assert.ok(url.searchParams.get('current'));
  });
});

describe('normalizeForecast — current conditions (004 FR-002)', () => {
  test('maps every field of a well-formed current block', () => {
    const { current } = normalizeForecast(currentPayload(), FETCHED_AT);

    assert.equal(current.time, '2026-07-31T10:00');
    assert.equal(current.condition.category, 'clear');
    assert.equal(current.condition.label, 'Clear sky');
    assert.equal(current.isDay, true);
    assert.equal(current.temperature, 40.2);
    assert.equal(current.apparent, 38.5);
    assert.equal(current.humidity, 13);
    assert.equal(current.precipitation, 0);
    assert.equal(current.windSpeed, 9.2);
    assert.equal(current.windDirection, 159);
  });

  test('keeps the full datetime, unsliced (data-model §1)', () => {
    // The age calculation needs the date part: 23:50 read at 00:05 is fifteen
    // minutes old, not twenty-three hours and forty-five. Slicing here would
    // make that bug invisible except around midnight.
    const { current } = normalizeForecast(currentPayload({ time: '2026-07-31T23:50' }), FETCHED_AT);
    assert.equal(current.time, '2026-07-31T23:50');
    assert.ok(current.time.includes('T'), 'the date part must survive');
  });

  test('is null when the payload carries no current block at all', () => {
    const payload = wellFormedPayload();
    assert.equal(normalizeForecast(payload, FETCHED_AT).current, null);
  });

  test('is null for an unusable current block, without failing the request', () => {
    for (const bad of [null, 'nonsense', [], 42, true]) {
      const payload = wellFormedPayload();
      payload.current = bad;
      const set = normalizeForecast(payload, FETCHED_AT);
      assert.equal(set.current, null, `expected null for ${JSON.stringify(bad)}`);
      // FR-012: the seven days survive untouched. A missing panel costs the
      // panel and nothing else.
      assert.equal(set.days.length, FORECAST_DAYS);
      assert.equal(set.days[0].isAvailable, true);
    }
  });

  test('nulls one field at a time, never the whole reading (FR-009)', () => {
    const cases = [
      ['temperature_2m', 'temperature'],
      ['apparent_temperature', 'apparent'],
      ['relative_humidity_2m', 'humidity'],
      ['precipitation', 'precipitation'],
      ['wind_speed_10m', 'windSpeed'],
      ['wind_direction_10m', 'windDirection']
    ];

    for (const [rawKey, mappedKey] of cases) {
      for (const bad of [null, undefined, 'warm', NaN, Infinity, {}]) {
        const { current } = normalizeForecast(
          currentPayload({ [rawKey]: bad }),
          FETCHED_AT
        );
        assert.equal(current[mappedKey], null, `${rawKey}=${String(bad)}`);
        // Every other field is untouched.
        assert.equal(current.condition.category, 'clear');
      }
    }
  });

  test('preserves a genuine zero across every numeric field (FR-009)', () => {
    // The bug this guards is invisible in ordinary weather: calm, dry and
    // freezing are things we know, not things we failed to fetch.
    const { current } = normalizeForecast(
      currentPayload({
        temperature_2m: 0,
        apparent_temperature: 0,
        relative_humidity_2m: 0,
        precipitation: 0,
        wind_speed_10m: 0,
        wind_direction_10m: 0
      }),
      FETCHED_AT
    );

    for (const key of [
      'temperature',
      'apparent',
      'humidity',
      'precipitation',
      'windSpeed',
      'windDirection'
    ]) {
      assert.equal(current[key], 0, `${key} must survive as 0, not null`);
    }
  });

  test('maps is_day as a tri-state (FR-015)', () => {
    assert.equal(normalizeForecast(currentPayload({ is_day: 1 }), FETCHED_AT).current.isDay, true);
    assert.equal(normalizeForecast(currentPayload({ is_day: 0 }), FETCHED_AT).current.isDay, false);

    // Absent or unusable must be null, never false: "the source did not say"
    // and "it is night" choose different sprites.
    for (const bad of [undefined, null, '1', true, 2, NaN]) {
      assert.equal(
        normalizeForecast(currentPayload({ is_day: bad }), FETCHED_AT).current.isDay,
        null,
        `is_day=${String(bad)} must be null, not false`
      );
    }
  });

  test('nulls an unusable time without discarding the reading', () => {
    for (const bad of [undefined, null, 'not-a-time', '2026-07-31', '2026-07-31T99:99', 5]) {
      const { current } = normalizeForecast(currentPayload({ time: bad }), FETCHED_AT);
      assert.equal(current.time, null, `time=${String(bad)}`);
      // The values are still good; only the age becomes unknown.
      assert.equal(current.temperature, 40.2);
    }
  });

  test('falls back to the unknown condition for a bad weather code', () => {
    const { current } = normalizeForecast(currentPayload({ weather_code: 'sunny' }), FETCHED_AT);
    assert.equal(current.condition.category, 'unknown');
    assert.equal(current.condition.spriteId, 'weather-unknown');
  });

  test('a temperature-free reading still normalises; omission is the render layer call', () => {
    // FR-010 omits the panel when the headline is missing, but that decision
    // belongs to the renderer. The normaliser stays dumb and reports what came.
    const { current } = normalizeForecast(currentPayload({ temperature_2m: null }), FETCHED_AT);
    assert.notEqual(current, null);
    assert.equal(current.temperature, null);
    assert.equal(current.humidity, 13);
  });

  test('does not disturb the seven days or the hourly data', () => {
    const set = normalizeForecast(currentPayload(), FETCHED_AT);
    assert.equal(set.days.length, FORECAST_DAYS);
    assert.equal(set.days[0].tempMax, 39.3);
    assert.equal(set.utcOffsetSeconds, 7200);
  });
});

// ---------------------------------------------------------------------------
// 005 — the previous day, and the window it must not move
// ---------------------------------------------------------------------------

/**
 * A payload shaped the way `past_days=1` shapes one: the daily and hourly blocks
 * both begin *yesterday*, so `daily.time[0]` is no longer today.
 */
function pastDayPayload({ currentTime = '2026-07-31T13:45', hourTemps = {} } = {}) {
  const days = [
    '2026-07-30', // yesterday — the row that used to anchor the window
    '2026-07-31',
    '2026-08-01',
    '2026-08-02',
    '2026-08-03',
    '2026-08-04',
    '2026-08-05',
    '2026-08-06'
  ];

  const time = [];
  const temperature_2m = [];
  for (const day of days) {
    for (let h = 0; h < 24; h += 1) {
      const stamp = `${day}T${String(h).padStart(2, '0')}:00`;
      time.push(stamp);
      temperature_2m.push(Object.hasOwn(hourTemps, stamp) ? hourTemps[stamp] : 18);
    }
  }

  return {
    utc_offset_seconds: 7200,
    daily: {
      time: days,
      weather_code: days.map(() => 3),
      temperature_2m_max: days.map(() => 30),
      temperature_2m_min: days.map(() => 20)
    },
    hourly: { time, temperature_2m },
    current: { time: currentTime, weather_code: 0, temperature_2m: 20, is_day: 1 }
  };
}

describe('FORECAST_URL — the previous day (005 FR-008)', () => {
  test('asks for exactly one past day, on the same single request', () => {
    const url = new URL(FORECAST_URL);
    assert.equal(url.searchParams.get('past_days'), '1');
    assert.equal(url.host, 'api.open-meteo.com', 'must stay the one host the CSP permits');
    assert.equal(url.searchParams.get('forecast_days'), '7', 'the forward window is unchanged');
  });

  test('does not reach for past_hours, which would balloon the hourly block', () => {
    // research R4: past_hours=24 ignores forecast_days and returns 408 records.
    const url = new URL(FORECAST_URL);
    assert.equal(url.searchParams.get('past_hours'), null);
    assert.equal(url.searchParams.get('forecast_hours'), null);
  });
});

describe('the seven-day window is anchored on the provider’s today (005 FR-012)', () => {
  test('a past_days-shaped payload still yields seven days starting today', () => {
    const set = normalizeForecast(pastDayPayload(), FETCHED_AT);

    assert.equal(set.days.length, FORECAST_DAYS);
    assert.equal(set.days[0].date, '2026-07-31', 'must start today, not yesterday');
    assert.equal(set.days[6].date, '2026-08-06', 'and must not drop the seventh day');
    assert.ok(
      !set.days.some((day) => day.date === '2026-07-30'),
      'yesterday must never appear as a day of the forecast'
    );
  });

  test('exactly one day is flagged as today, and it is today', () => {
    const set = normalizeForecast(pastDayPayload(), FETCHED_AT);
    const flagged = set.days.filter((day) => day.isToday);

    assert.equal(flagged.length, 1);
    assert.equal(flagged[0].date, '2026-07-31');
  });

  test('anchors on current.time when it is present', () => {
    // daily.time[0] is 2026-07-30; current says it is the 31st. current wins.
    const set = normalizeForecast(pastDayPayload(), FETCHED_AT);
    assert.equal(set.days[0].date, '2026-07-31');
  });

  test('falls back to fetchedAt shifted by the provider offset when current is unusable', () => {
    const payload = pastDayPayload();
    payload.current = { time: 'not-a-timestamp', temperature_2m: 20 };
    // FETCHED_AT is 10:00 UTC on the 31st; +7200s is 12:00 on the 31st.
    const set = normalizeForecast(payload, FETCHED_AT);
    assert.equal(set.days[0].date, '2026-07-31', 'must not fall back to daily.time[0]');
  });

  test('the offset is applied in the provider frame, not the visitor’s', () => {
    // 23:30 UTC on the 31st is already 01:30 on 1 August in Tata. A visitor-frame
    // calculation would start the window a day early, and be invisible to anyone
    // testing from Budapest.
    const payload = pastDayPayload();
    delete payload.current;
    const set = normalizeForecast(payload, Date.UTC(2026, 6, 31, 23, 30, 0));
    assert.equal(set.days[0].date, '2026-08-01');
  });

  test('falls back to daily.time[0] when neither current nor offset is available', () => {
    // The pre-005 behaviour, preserved exactly for a payload carrying neither.
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    assert.equal(set.days[0].date, '2026-07-31');
    assert.equal(set.days.length, FORECAST_DAYS);
  });

  test('throws only when no source yields a usable date', () => {
    const payload = wellFormedPayload();
    payload.daily.time = ['nonsense'];
    assert.throws(() => normalizeForecast(payload, FETCHED_AT), ForecastError);
  });
});

describe('previousTemperature (005 FR-007)', () => {
  test('reads the matching clock hour on the previous day', () => {
    const set = normalizeForecast(
      pastDayPayload({ hourTemps: { '2026-07-30T13:00': 15.4 } }),
      FETCHED_AT
    );
    assert.equal(set.current.previousTemperature, 15.4);
  });

  test('floors the observation to its hour rather than rounding to the nearest', () => {
    // 13:45 rounds to 14:00. Flooring must take 13:00 — see the 23:45 case below
    // for why "nearest" is not merely a different choice but a wrong one.
    const set = normalizeForecast(
      pastDayPayload({
        currentTime: '2026-07-31T13:45',
        hourTemps: { '2026-07-30T13:00': 11, '2026-07-30T14:00': 22 }
      }),
      FETCHED_AT
    );
    assert.equal(set.current.previousTemperature, 11, 'must floor to 13:00, not round to 14:00');
  });

  test('an observation at 23:45 still lands on yesterday, never on today', () => {
    // The case that killed the nearest-hour rule (research R5): rounding 23:45 to
    // 00:00 and stepping back a day lands on *today* at midnight, so the line
    // would say "yesterday" about a record dated today.
    const set = normalizeForecast(
      pastDayPayload({
        currentTime: '2026-07-31T23:45',
        hourTemps: { '2026-07-30T23:00': 7, '2026-07-31T00:00': 99 }
      }),
      FETCHED_AT
    );
    assert.equal(set.current.previousTemperature, 7);
  });

  test('a genuine zero survives as zero', () => {
    const set = normalizeForecast(
      pastDayPayload({ hourTemps: { '2026-07-30T13:00': 0 } }),
      FETCHED_AT
    );
    assert.equal(set.current.previousTemperature, 0, 'freezing is a value, not an absence');
  });

  test('never substitutes a neighbouring hour when the matching one is absent', () => {
    const payload = pastDayPayload();
    const index = payload.hourly.time.indexOf('2026-07-30T13:00');
    payload.hourly.time.splice(index, 1);
    payload.hourly.temperature_2m.splice(index, 1);

    const set = normalizeForecast(payload, FETCHED_AT);
    assert.equal(set.current.previousTemperature, null);
  });

  test('rejects a sentinel standing in for a reading', () => {
    const set = normalizeForecast(
      pastDayPayload({ hourTemps: { '2026-07-30T13:00': -9999 } }),
      FETCHED_AT
    );
    assert.equal(set.current.previousTemperature, null);
  });

  test('rejects a value beyond either plausibility bound', () => {
    for (const value of [-90.1, 60.1]) {
      const set = normalizeForecast(
        pastDayPayload({ hourTemps: { '2026-07-30T13:00': value } }),
        FETCHED_AT
      );
      assert.equal(set.current.previousTemperature, null, `${value} should be rejected`);
    }
  });

  test('keeps the extremes themselves, which are real records', () => {
    for (const value of [-90, 60]) {
      const set = normalizeForecast(
        pastDayPayload({ hourTemps: { '2026-07-30T13:00': value } }),
        FETCHED_AT
      );
      assert.equal(set.current.previousTemperature, value);
    }
  });

  test('is null for a non-number, a null, and a missing hourly block', () => {
    for (const value of [null, 'warm', undefined]) {
      const set = normalizeForecast(
        pastDayPayload({ hourTemps: { '2026-07-30T13:00': value } }),
        FETCHED_AT
      );
      assert.equal(set.current.previousTemperature, null);
    }

    const noHourly = pastDayPayload();
    delete noHourly.hourly;
    assert.equal(normalizeForecast(noHourly, FETCHED_AT).current.previousTemperature, null);
  });

  test('is null when the observation carries no usable stamp', () => {
    const set = normalizeForecast(
      pastDayPayload({ currentTime: 'whenever' }),
      FETCHED_AT
    );
    assert.equal(set.current.previousTemperature, null);
  });

  test('a payload with no previous day at all is a success, not a failure', () => {
    // The state on any response that does not carry past_days — the line simply
    // does not render (FR-005).
    const payload = currentPayload();
    const set = normalizeForecast(payload, FETCHED_AT);
    assert.equal(set.current.previousTemperature, null);
    assert.equal(set.days.length, FORECAST_DAYS);
  });
});

describe('forecastUrl — the request varies by place, and only by place (006)', () => {
  const TOKYO = { name: 'Tokyo', country: 'Japan', latitude: 35.6895, longitude: 139.6917 };
  const LIMA = { name: 'Lima', country: 'Peru', latitude: -12.0464, longitude: -77.0428 };

  test('carries the given coordinates', () => {
    const url = new URL(forecastUrl(TOKYO));
    assert.equal(url.searchParams.get('latitude'), '35.6895');
    assert.equal(url.searchParams.get('longitude'), '139.6917');
  });

  test('carries negative coordinates unmangled', () => {
    const url = new URL(forecastUrl(LIMA));
    assert.equal(url.searchParams.get('latitude'), '-12.0464');
    assert.equal(url.searchParams.get('longitude'), '-77.0428');
  });

  test('asks the provider to resolve the timezone from those coordinates (FR-009)', () => {
    // The whole of FR-009 rests on this one parameter: the provider pre-shifts
    // every stamp into the selected place's own local time, which is the frame
    // every existing time path in the page already reads.
    assert.equal(new URL(forecastUrl(TOKYO)).searchParams.get('timezone'), 'auto');
    assert.equal(new URL(forecastUrl(LIMA)).searchParams.get('timezone'), 'auto');
  });

  test('never names a fixed timezone for any place', () => {
    for (const place of [DEFAULT_PLACE, TOKYO, LIMA]) {
      assert.doesNotMatch(forecastUrl(place), /Budapest/);
    }
  });

  test('keeps every other parameter identical across places', () => {
    // The invariant half of the request. If a place could vary the field lists
    // or the model, a searched city could silently render fewer values than
    // Tata does — the failure mode DC-005 was written about.
    const a = new URL(forecastUrl(TOKYO)).searchParams;
    const b = new URL(forecastUrl(LIMA)).searchParams;

    for (const key of ['daily', 'hourly', 'current', 'forecast_days', 'past_days', 'models', 'timezone']) {
      assert.equal(a.get(key), b.get(key), `${key} differs between places`);
      assert.equal(a.get(key), new URL(FORECAST_URL).searchParams.get(key));
    }
  });

  test('keeps the model pinned for every place (DC-005, research R1)', () => {
    // Verified live at five locations spanning +10 to -5; the pin returns a
    // complete payload at all of them, so it is not narrowed for distant places.
    for (const place of [DEFAULT_PLACE, TOKYO, LIMA]) {
      assert.equal(new URL(forecastUrl(place)).searchParams.get('models'), 'gfs_seamless');
    }
  });

  test('differs between two places only in latitude and longitude', () => {
    const differing = [];
    const a = new URL(forecastUrl(TOKYO)).searchParams;
    const b = new URL(forecastUrl(LIMA)).searchParams;

    for (const [key, value] of a) {
      if (b.get(key) !== value) differing.push(key);
    }

    assert.deepEqual(differing.sort(), ['latitude', 'longitude']);
  });

  test('carries no credential of any kind, for any place', () => {
    assert.doesNotMatch(forecastUrl(TOKYO), /key|token|apikey|secret/i);
  });

  test('is built from the same digits placeKey uses (FR-015a)', () => {
    // If these two conversions ever disagreed, a saved copy would be filed
    // under a key that does not describe the request that produced it.
    const url = new URL(forecastUrl(TOKYO));
    assert.equal(
      `${url.searchParams.get('latitude')},${url.searchParams.get('longitude')}`,
      placeKey(TOKYO)
    );
  });
});

describe('normalizeForecast — the place travels with the set (006 FR-008a)', () => {
  const VIENNA = { name: 'Vienna', country: 'Austria', region: 'Vienna', latitude: 48.20849, longitude: 16.37208 };

  test('returns the place it was given', () => {
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT, VIENNA);
    assert.deepEqual(set.place, VIENNA);
  });

  test('defaults to Tata when no place is given', () => {
    // Keeps every pre-006 call site and test correct without threading a place
    // through it, and makes the default the one place needing no lookup.
    assert.deepEqual(normalizeForecast(wellFormedPayload(), FETCHED_AT).place, DEFAULT_PLACE);
  });

  test('does not carry the old location string', () => {
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT, VIENNA);
    assert.equal(set.location, undefined);
  });

  test('normalises days identically whichever place is passed', () => {
    const tata = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    const vienna = normalizeForecast(wellFormedPayload(), FETCHED_AT, VIENNA);
    // FR-022: this feature changes what place the days describe, not how they
    // are parsed.
    assert.deepEqual(vienna.days, tata.days);
    assert.equal(vienna.days.length, FORECAST_DAYS);
  });
});
