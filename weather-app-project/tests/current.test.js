import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  spriteForCurrent,
  observationAgeMs,
  isObservationStale,
  STALE_AFTER_MS
} from '../public/scripts/current.js';
import { CATEGORIES, conditionFromCode } from '../public/scripts/weather-codes.js';

/** The condition object shape `conditionFromCode` produces, for any category. */
function condition(category) {
  return { category, label: category, spriteId: `weather-${category}` };
}

describe('spriteForCurrent — daytime', () => {
  test('returns the plain sprite for every category when it is day', () => {
    for (const category of CATEGORIES) {
      assert.equal(
        spriteForCurrent(condition(category), true),
        `weather-${category}`,
        `${category} in daylight`
      );
    }
  });
});

describe('spriteForCurrent — night (FR-015)', () => {
  test('swaps in a night variant for clear and partly-cloudy', () => {
    assert.equal(spriteForCurrent(condition('clear'), false), 'weather-clear-night');
    assert.equal(
      spriteForCurrent(condition('partly-cloudy'), false),
      'weather-partly-cloudy-night'
    );
  });

  test('leaves every other category on its daytime sprite', () => {
    // Rain, snow, fog, overcast and thunder read the same after dark, and the
    // page has no night artwork for them. Asking for one would produce a
    // dangling <use> reference and an invisible sprite.
    for (const category of ['cloudy', 'fog', 'rain', 'snow', 'thunderstorm', 'unknown']) {
      assert.equal(
        spriteForCurrent(condition(category), false),
        `weather-${category}`,
        `${category} must not gain a night variant`
      );
    }
  });
});

describe('spriteForCurrent — no daylight signal (FR-015)', () => {
  test('a null isDay falls back to the daytime sprite, never night', () => {
    // This is the assertion that catches `!isDay` written in place of
    // `isDay === false`. With the wrong test every category below would gain a
    // moon, including at noon, and nothing else in the suite would notice.
    for (const category of CATEGORIES) {
      assert.equal(
        spriteForCurrent(condition(category), null),
        `weather-${category}`,
        `${category} with an unknown daylight state`
      );
    }
  });

  test('undefined and other non-boolean daylight values also fall back to day', () => {
    for (const isDay of [undefined, 0, '', 'false', NaN]) {
      assert.equal(
        spriteForCurrent(condition('clear'), isDay),
        'weather-clear',
        `isDay=${String(isDay)} must not select the night sprite`
      );
    }
  });
});

describe('spriteForCurrent — hostile input', () => {
  test('never throws and always names a real sprite', () => {
    for (const bad of [null, undefined, {}, [], 'clear', 42, { category: 'clear' }]) {
      for (const isDay of [true, false, null]) {
        const result = spriteForCurrent(bad, isDay);
        assert.equal(typeof result, 'string');
        assert.ok(result.startsWith('weather-'), `got ${result}`);
      }
    }
  });

  test('falls back to the unknown sprite when there is no usable sprite id', () => {
    assert.equal(spriteForCurrent(null, false), 'weather-unknown');
    assert.equal(spriteForCurrent({ category: 'clear', spriteId: '' }, false), 'weather-unknown');
  });

  test('accepts a real conditionFromCode result unchanged', () => {
    // Guards the seam: if weather-codes.js ever stopped emitting `category`,
    // the night rule would silently stop firing rather than fail loudly.
    assert.equal(spriteForCurrent(conditionFromCode(0), false), 'weather-clear-night');
    assert.equal(spriteForCurrent(conditionFromCode(0), true), 'weather-clear');
    assert.equal(spriteForCurrent(conditionFromCode(2), false), 'weather-partly-cloudy-night');
    assert.equal(spriteForCurrent(conditionFromCode(61), false), 'weather-rain');
  });
});

// ---------------------------------------------------------------------------
// 004 US2 — observation age and staleness
// ---------------------------------------------------------------------------

/** Epoch ms for a real instant, built explicitly so no test depends on the host clock. */
function utc(y, mo, d, h, mi) {
  return Date.UTC(y, mo - 1, d, h, mi, 0);
}

describe('observationAgeMs — the time frame (data-model §3)', () => {
  test('measures against the source offset, not the host timezone', () => {
    // 16:45 in a UTC+2 zone is 14:45 UTC. Read at 15:00 UTC it is 15 minutes
    // old — whatever timezone the machine running this happens to be in.
    const age = observationAgeMs('2026-08-04T16:45', 7200, utc(2026, 8, 4, 15, 0));
    assert.equal(age, 15 * 60 * 1000);
  });

  test('gives the same age for the same instant at any source offset', () => {
    // This is the assertion that fails if `new Date(observationTime)` is used
    // instead of the offset conversion. Three labellings of one real moment:
    // 14:45 UTC expressed at +2, at 0, and at -5.
    const now = utc(2026, 8, 4, 15, 0);
    const expected = 15 * 60 * 1000;

    assert.equal(observationAgeMs('2026-08-04T16:45', 7200, now), expected, '+02:00');
    assert.equal(observationAgeMs('2026-08-04T14:45', 0, now), expected, 'UTC');
    assert.equal(observationAgeMs('2026-08-04T09:45', -18000, now), expected, '-05:00');
  });

  test('a fresh reading is zero or near-zero', () => {
    assert.equal(observationAgeMs('2026-08-04T16:00', 7200, utc(2026, 8, 4, 14, 0)), 0);
  });

  test('crosses midnight correctly (data-model §1)', () => {
    // The reason `time` keeps its date part. 23:50 read at 00:05 the next day is
    // fifteen minutes old. If the date were sliced off, the two timestamps would
    // land on the same day and this would read as 23h45m — a bug invisible
    // except in the ten minutes either side of midnight.
    const age = observationAgeMs('2026-08-04T23:50', 7200, utc(2026, 8, 4, 22, 5));
    assert.equal(age, 15 * 60 * 1000);
  });

  test('crosses a month and a year boundary correctly', () => {
    // Local 2026-12-31T23:55 at +01:00 is 22:55 UTC. Ten minutes later in real
    // time is 23:05 UTC — by which point the *local* date has rolled into 2027
    // while the UTC date has not. Exactly the mismatch the offset conversion
    // has to survive.
    assert.equal(
      observationAgeMs('2026-12-31T23:55', 3600, utc(2026, 12, 31, 23, 5)),
      10 * 60 * 1000
    );
  });

  test('clamps a future observation to zero rather than reporting a negative age', () => {
    const age = observationAgeMs('2026-08-04T17:00', 7200, utc(2026, 8, 4, 14, 0));
    assert.equal(age, 0);
  });

  test('accepts an offset of exactly zero', () => {
    // Guards a `!utcOffsetSeconds` falsiness bug: UTC is a real offset.
    assert.equal(observationAgeMs('2026-08-04T14:45', 0, utc(2026, 8, 4, 15, 0)), 15 * 60 * 1000);
  });

  test('accepts a seconds-bearing timestamp', () => {
    assert.equal(
      observationAgeMs('2026-08-04T16:45:00', 7200, utc(2026, 8, 4, 15, 0)),
      15 * 60 * 1000
    );
  });

  test('is null when the timestamp is unusable', () => {
    for (const bad of [
      null,
      undefined,
      '',
      'not-a-time',
      '2026-08-04',
      '2026-08-04T24:00',
      '2026-08-04T16:60',
      '2026-08-04 16:45',
      16.45,
      {},
      []
    ]) {
      assert.equal(
        observationAgeMs(bad, 7200, utc(2026, 8, 4, 15, 0)),
        null,
        `time=${JSON.stringify(bad)}`
      );
    }
  });

  test('is null when the offset is unusable', () => {
    for (const bad of [null, undefined, '7200', NaN, Infinity, {}]) {
      assert.equal(
        observationAgeMs('2026-08-04T16:45', bad, utc(2026, 8, 4, 15, 0)),
        null,
        `offset=${String(bad)}`
      );
    }
  });

  test('never throws, whatever it is handed', () => {
    for (const a of [null, undefined, 'x', 5, {}, []]) {
      for (const b of [null, undefined, 'x', 5, {}, []]) {
        assert.doesNotThrow(() => observationAgeMs(a, b, NaN));
      }
    }
  });
});

describe('isObservationStale (FR-011)', () => {
  test('the threshold is 30 minutes', () => {
    // Amended from 20 during planning: the source quantises to 15-minute steps,
    // so at 20 this notice would have fired for most of the retention window
    // and stopped being read (research R2).
    assert.equal(STALE_AFTER_MS, 30 * 60 * 1000);
  });

  test('is quiet below the threshold and speaks above it', () => {
    const min = 60 * 1000;
    assert.equal(isObservationStale(29 * min), false, '29 minutes is not stale');
    assert.equal(isObservationStale(30 * min), false, 'exactly at the threshold is not stale');
    assert.equal(isObservationStale(30 * min + 1), true, 'a millisecond past is stale');
    assert.equal(isObservationStale(31 * min), true, '31 minutes is stale');
    assert.equal(isObservationStale(0), false);
  });

  test('an unknown age is not stale', () => {
    // Firing the warning here would mean shouting precisely when there is no
    // evidence at all that the reading is old.
    assert.equal(isObservationStale(null), false);
    assert.equal(isObservationStale(undefined), false);
    assert.equal(isObservationStale(NaN), false);
    assert.equal(isObservationStale('45'), false);
  });

  test('composes with observationAgeMs end to end', () => {
    const now = utc(2026, 8, 4, 15, 0);
    // 14:00 UTC labelled at +02:00 is 16:00 local — an hour before `now`.
    assert.equal(isObservationStale(observationAgeMs('2026-08-04T16:00', 7200, now)), true);
    assert.equal(isObservationStale(observationAgeMs('2026-08-04T16:45', 7200, now)), false);
    assert.equal(isObservationStale(observationAgeMs(null, 7200, now)), false);
  });
});
