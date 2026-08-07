import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  weekdayLabel,
  dateLabel,
  temperatureLabel,
  comparisonLabel,
  lastUpdatedLabel,
  percentLabel,
  precipitationLabel,
  windSpeedLabel,
  windDirectionLabel,
  uvIndexLabel,
  clockLabel,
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

// ---------------------------------------------------------------------------
// 002 — selected-day detail formatters.
//
// The rule every one of these shares: 0 is data, null is absence. Rendering a
// real "0 mm" as "–" would tell a visitor we have no forecast when in fact we
// forecast no rain.
// ---------------------------------------------------------------------------

const UNUSABLE = [null, undefined, Number.NaN, Infinity, -Infinity, '', 'x', {}, []];

describe('percentLabel', () => {
  test('renders a whole-number percentage', () => {
    assert.equal(percentLabel(60), '60%');
    assert.equal(percentLabel(100), '100%');
    assert.equal(percentLabel(5.4), '5%');
    assert.equal(percentLabel(5.6), '6%');
  });

  test('renders a genuine zero as data, not as missing', () => {
    assert.equal(percentLabel(0), '0%');
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of UNUSABLE) {
      assert.equal(percentLabel(bad), NO_VALUE);
    }
  });
});

describe('precipitationLabel', () => {
  test('renders millimetres with one decimal where useful', () => {
    assert.equal(precipitationLabel(2.4), '2.4 mm');
    assert.equal(precipitationLabel(12), '12 mm');
  });

  test('renders a genuine zero as data, not as missing', () => {
    assert.equal(precipitationLabel(0), '0 mm');
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of UNUSABLE) {
      assert.equal(precipitationLabel(bad), NO_VALUE);
    }
  });
});

describe('windSpeedLabel', () => {
  test('rounds to whole km/h', () => {
    assert.equal(windSpeedLabel(13.7), '14 km/h');
    assert.equal(windSpeedLabel(22.0), '22 km/h');
  });

  test('renders calm as zero, not as missing', () => {
    assert.equal(windSpeedLabel(0), '0 km/h');
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of UNUSABLE) {
      assert.equal(windSpeedLabel(bad), NO_VALUE);
    }
  });
});

describe('windDirectionLabel', () => {
  test('maps degrees onto the 8-point compass', () => {
    assert.equal(windDirectionLabel(0), 'N');
    assert.equal(windDirectionLabel(45), 'NE');
    assert.equal(windDirectionLabel(90), 'E');
    assert.equal(windDirectionLabel(135), 'SE');
    assert.equal(windDirectionLabel(180), 'S');
    assert.equal(windDirectionLabel(225), 'SW');
    assert.equal(windDirectionLabel(270), 'W');
    assert.equal(windDirectionLabel(315), 'NW');
  });

  test('wraps 360 back to north', () => {
    assert.equal(windDirectionLabel(360), 'N');
    assert.equal(windDirectionLabel(359), 'N');
  });

  test('rounds to the nearest point', () => {
    assert.equal(windDirectionLabel(150), 'SE');
    assert.equal(windDirectionLabel(22), 'N');
    assert.equal(windDirectionLabel(23), 'NE');
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of UNUSABLE) {
      assert.equal(windDirectionLabel(bad), NO_VALUE);
    }
  });
});

describe('uvIndexLabel', () => {
  test('renders the index with no unit', () => {
    assert.equal(uvIndexLabel(6.7), '6.7');
    assert.equal(uvIndexLabel(7), '7');
  });

  test('renders a genuine zero as data, not as missing', () => {
    assert.equal(uvIndexLabel(0), '0');
  });

  test('returns the no-value token for unusable input', () => {
    for (const bad of UNUSABLE) {
      assert.equal(uvIndexLabel(bad), NO_VALUE);
    }
  });
});

describe('clockLabel', () => {
  test('slices the local HH:MM out of an ISO local datetime', () => {
    assert.equal(clockLabel('2026-07-31T05:22'), '05:22');
    assert.equal(clockLabel('2026-07-31T20:23'), '20:23');
    assert.equal(clockLabel('2026-08-06T05:30:00'), '05:30');
  });

  test('does not shift with the visitor timezone', () => {
    // The whole point of slicing rather than parsing: the API already did
    // the conversion to Tata local time (research R5).
    const original = process.env.TZ;
    try {
      for (const zone of ['Pacific/Honolulu', 'Pacific/Kiritimati', 'UTC']) {
        process.env.TZ = zone;
        assert.equal(clockLabel('2026-07-31T05:22'), '05:22', zone);
      }
    } finally {
      process.env.TZ = original;
    }
  });

  test('accepts midnight', () => {
    assert.equal(clockLabel('2026-07-31T00:00'), '00:00');
  });

  test('passes through an already-reduced HH:MM', () => {
    // The seam that bit us: normalizeForecast stores "05:22", not the full
    // ISO string, so rendering must not reject the reduced form. Composing
    // the two layers is the only thing that catches this — each is fine alone.
    assert.equal(clockLabel('05:22'), '05:22');
    assert.equal(clockLabel('20:23'), '20:23');
    assert.equal(clockLabel('00:00'), '00:00');
    assert.equal(clockLabel('23:59'), '23:59');
  });

  test('still rejects an out-of-range bare time', () => {
    assert.equal(clockLabel('24:00'), NO_VALUE);
    assert.equal(clockLabel('05:60'), NO_VALUE);
    assert.equal(clockLabel('5:22'), NO_VALUE);
  });

  test('returns the no-value token for anything not YYYY-MM-DDTHH:MM', () => {
    const bad = [
      ...UNUSABLE,
      '2026-07-31',
      '2026-07-31 05:22',
      '2026-07-31T5:22',
      '2026-13-45T05:22',
      '2026-07-31T25:00',
      '2026-07-31T05:60'
    ];
    for (const value of bad) {
      assert.equal(clockLabel(value), NO_VALUE, String(value));
    }
  });
});

// ---------------------------------------------------------------------------
// 005 — comparisonLabel
// ---------------------------------------------------------------------------

describe('comparisonLabel (005 FR-002, FR-003, FR-004)', () => {
  test('names the magnitude and the direction', () => {
    assert.equal(
      comparisonLabel({ direction: 'warmer', degrees: 3 }),
      '3° warmer than at this time yesterday'
    );
    assert.equal(
      comparisonLabel({ direction: 'colder', degrees: 12 }),
      '12° colder than at this time yesterday'
    );
  });

  test('spells out that the baseline is the same time of day (FR-003)', () => {
    // "3° colder than yesterday" would read as a comparison against the day as a
    // whole — its high, or its general character — which is a different claim.
    const label = comparisonLabel({ direction: 'colder', degrees: 3 });
    assert.match(label, /at this time yesterday/);
  });

  test('the "about the same" sentence carries no number at all (FR-004)', () => {
    const label = comparisonLabel({ direction: 'same', degrees: 0 });
    assert.equal(label, 'About the same as at this time yesterday');
    assert.ok(!/\d/.test(label), 'a stated difference of zero contradicts itself');
  });

  test('claims nothing about provenance (FR-020)', () => {
    // Both sides are the pinned model's output, not measurements (research R2/R3).
    for (const comparison of [
      { direction: 'warmer', degrees: 3 },
      { direction: 'colder', degrees: 3 },
      { direction: 'same', degrees: 0 }
    ]) {
      assert.ok(
        !/measur|observ|actual/i.test(comparisonLabel(comparison)),
        `provenance claim in: ${comparisonLabel(comparison)}`
      );
    }
  });

  test('null passes straight through, so the caller has one absence check', () => {
    assert.equal(comparisonLabel(null), null);
    assert.equal(comparisonLabel(undefined), null);
  });

  test('returns null rather than NO_VALUE — absence removes the element (FR-005)', () => {
    // Every other formatter here fills a labelled cell that must not collapse.
    // This one's absence removes an element, so a dash would be a placeholder
    // exactly where FR-005 forbids one.
    assert.equal(comparisonLabel(null), null);
    assert.notEqual(comparisonLabel(null), NO_VALUE);
  });

  test('rejects a direction with a zero magnitude', () => {
    // "0° warmer than at this time yesterday" is the sentence FR-004 exists to
    // prevent; the invariant is enforced here as well as at the source.
    assert.equal(comparisonLabel({ direction: 'warmer', degrees: 0 }), null);
    assert.equal(comparisonLabel({ direction: 'colder', degrees: 0 }), null);
  });

  test('rejects "same" carrying a magnitude', () => {
    assert.equal(comparisonLabel({ direction: 'same', degrees: 4 }), null);
  });

  test('rejects unknown directions and malformed magnitudes', () => {
    assert.equal(comparisonLabel({ direction: 'hotter', degrees: 3 }), null);
    assert.equal(comparisonLabel({ degrees: 3 }), null);
    for (const degrees of [null, '3', NaN, Infinity, 1.5, -2]) {
      assert.equal(
        comparisonLabel({ direction: 'warmer', degrees }),
        null,
        `should reject degrees=${String(degrees)}`
      );
    }
  });

  test('never throws, whatever it is handed', () => {
    for (const value of ['x', 42, [], Object.create(null), () => {}]) {
      assert.doesNotThrow(() => comparisonLabel(value));
    }
  });
});
