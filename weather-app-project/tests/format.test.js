import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  weekdayLabel,
  dateLabel,
  temperatureLabel,
  lastUpdatedLabel,
  NO_VALUE
} from '../public/scripts/format.js';

describe('weekdayLabel', () => {
  test('returns the short English weekday', () => {
    assert.equal(weekdayLabel('2026-07-31'), 'Fri');
    assert.equal(weekdayLabel('2026-08-01'), 'Sat');
    assert.equal(weekdayLabel('2026-08-02'), 'Sun');
  });

  test('treats the input as a calendar date, not an instant', () => {
    // The critical timezone case: a visitor west of UTC must not see the
    // weekday slip back a day. Parsing as UTC midnight guarantees this.
    const original = process.env.TZ;
    try {
      process.env.TZ = 'Pacific/Honolulu'; // UTC-10
      assert.equal(weekdayLabel('2026-07-31'), 'Fri');
      process.env.TZ = 'Pacific/Kiritimati'; // UTC+14
      assert.equal(weekdayLabel('2026-07-31'), 'Fri');
    } finally {
      process.env.TZ = original;
    }
  });

  test('handles leap days and year boundaries', () => {
    assert.equal(weekdayLabel('2028-02-29'), 'Tue');
    assert.equal(weekdayLabel('2026-01-01'), 'Thu');
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of [null, undefined, '', 'not-a-date', '2026-13-45', 42, {}]) {
      assert.equal(weekdayLabel(bad), NO_VALUE);
    }
  });
});

describe('dateLabel', () => {
  test('returns a short day-and-month label', () => {
    assert.equal(dateLabel('2026-07-31'), '31 Jul');
    assert.equal(dateLabel('2026-08-01'), '1 Aug');
    assert.equal(dateLabel('2026-12-25'), '25 Dec');
  });

  test('does not shift under a non-UTC timezone', () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = 'Pacific/Honolulu';
      assert.equal(dateLabel('2026-07-31'), '31 Jul');
    } finally {
      process.env.TZ = original;
    }
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of [null, undefined, 'rubbish', '2026-02-30']) {
      assert.equal(dateLabel(bad), NO_VALUE);
    }
  });
});

describe('temperatureLabel', () => {
  test('appends a degree sign with no unit letter', () => {
    assert.equal(temperatureLabel(28), '28°');
    assert.equal(temperatureLabel(0), '0°');
  });

  test('rounds half away from zero', () => {
    assert.equal(temperatureLabel(27.6), '28°');
    assert.equal(temperatureLabel(27.4), '27°');
    assert.equal(temperatureLabel(27.5), '28°');
    // Math.round(-11.5) is -11 in JS; half-away-from-zero must give -12.
    assert.equal(temperatureLabel(-11.5), '-12°');
    assert.equal(temperatureLabel(-4.2), '-4°');
  });

  test('renders extreme values without special-casing', () => {
    assert.equal(temperatureLabel(41), '41°');
    assert.equal(temperatureLabel(-27), '-27°');
  });

  test('renders the no-value token for missing or unusable values', () => {
    for (const bad of [null, undefined, Number.NaN, 'warm', {}, Number.POSITIVE_INFINITY]) {
      assert.equal(temperatureLabel(bad), NO_VALUE);
    }
  });
});

describe('lastUpdatedLabel', () => {
  const now = Date.UTC(2026, 6, 31, 12, 0, 0);
  const minute = 60 * 1000;
  const hour = 60 * minute;

  test('describes very recent updates as just now', () => {
    assert.match(lastUpdatedLabel(now - 5 * 1000, now), /just now/i);
  });

  test('describes minutes, singular and plural', () => {
    assert.match(lastUpdatedLabel(now - minute, now), /1 minute ago/);
    assert.match(lastUpdatedLabel(now - 5 * minute, now), /5 minutes ago/);
  });

  test('describes hours', () => {
    assert.match(lastUpdatedLabel(now - hour, now), /1 hour ago/);
    assert.match(lastUpdatedLabel(now - 5 * hour, now), /5 hours ago/);
  });

  test('describes yesterday and older', () => {
    assert.match(lastUpdatedLabel(now - 26 * hour, now), /yesterday/i);
    assert.match(lastUpdatedLabel(now - 72 * hour, now), /3 days ago/);
  });

  test('never throws on unusable timestamps', () => {
    for (const bad of [null, undefined, Number.NaN, 'yesterday']) {
      assert.equal(typeof lastUpdatedLabel(bad, now), 'string');
    }
  });

  test('tolerates a clock skew that puts the fetch slightly in the future', () => {
    assert.match(lastUpdatedLabel(now + 5 * 1000, now), /just now/i);
  });
});
