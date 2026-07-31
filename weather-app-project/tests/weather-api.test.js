import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeForecast,
  ForecastError,
  FORECAST_URL,
  FORECAST_DAYS
} from '../public/scripts/weather-api.js';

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
    assert.equal(url.searchParams.get('timezone'), 'Europe/Budapest');
    assert.equal(url.searchParams.get('forecast_days'), '7');
    assert.equal(
      url.searchParams.get('daily'),
      'weather_code,temperature_2m_max,temperature_2m_min'
    );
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

  test('carries the fixed location and source attribution', () => {
    const set = normalizeForecast(wellFormedPayload(), FETCHED_AT);
    assert.equal(set.location, 'Tata, Hungary');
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
