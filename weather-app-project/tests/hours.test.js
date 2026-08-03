import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { hoursForDay, currentHourLabel, resolveChosenHour } from '../public/scripts/hours.js';

/** `n` consecutive hours from midnight, as a day's `hours` array holds them. */
function hours(count = 24, startHour = 0) {
  return Array.from({ length: count }, (_, index) => ({
    time: `${String(startHour + index).padStart(2, '0')}:00`,
    temperature: 20 + index,
    precipChance: index
  }));
}

const labels = (list) => list.map((hour) => hour.time);

describe('hoursForDay', () => {
  test('returns the array a day carries', () => {
    const day = { date: '2026-08-03', hours: hours(24) };
    assert.equal(hoursForDay(day).length, 24);
    assert.equal(hoursForDay(day)[16].time, '16:00');
  });

  test('returns [] for every shape of missing data', () => {
    assert.deepEqual(hoursForDay({ hours: [] }), []);
    assert.deepEqual(hoursForDay({}), []);
    assert.deepEqual(hoursForDay({ hours: null }), []);
    assert.deepEqual(hoursForDay({ hours: 'nope' }), []);
    assert.deepEqual(hoursForDay(null), []);
    assert.deepEqual(hoursForDay(undefined), []);
  });
});

describe('currentHourLabel', () => {
  // 2026-08-03T10:37Z with a +02:00 offset is 12:37 local, so the label is 12:00.
  const nowMs = Date.UTC(2026, 7, 3, 10, 37, 12);

  test('derives the hour in the source frame, not UTC', () => {
    assert.equal(currentHourLabel(nowMs, 7200), '12:00');
    assert.equal(currentHourLabel(nowMs, 0), '10:00');
    assert.equal(currentHourLabel(nowMs, 3600), '11:00');
  });

  test('truncates to the hour rather than rounding', () => {
    // 10:59 local must still be "10:00" — rounding would name an hour that has
    // not started, and mark the wrong tile as current.
    assert.equal(currentHourLabel(Date.UTC(2026, 7, 3, 8, 59, 59), 7200), '10:00');
    assert.equal(currentHourLabel(Date.UTC(2026, 7, 3, 9, 0, 0), 7200), '11:00');
  });

  test('wraps across midnight and pads single digits', () => {
    // 23:30 UTC plus two hours is 01:30 the next day.
    assert.equal(currentHourLabel(Date.UTC(2026, 7, 3, 23, 30), 7200), '01:00');
    assert.equal(currentHourLabel(Date.UTC(2026, 7, 3, 22, 0), 7200), '00:00');
  });

  test('handles a negative offset', () => {
    assert.equal(currentHourLabel(Date.UTC(2026, 7, 3, 1, 0), -7200), '23:00');
  });

  test('returns null for an unusable offset, never a guess', () => {
    // Degrading to "no hour marked as current" is correct; falling back to the
    // visitor's own timezone would mark the wrong tile (data-model §4).
    assert.equal(currentHourLabel(nowMs, null), null);
    assert.equal(currentHourLabel(nowMs, undefined), null);
    assert.equal(currentHourLabel(nowMs, NaN), null);
    assert.equal(currentHourLabel(nowMs, Infinity), null);
    assert.equal(currentHourLabel(nowMs, '7200'), null);
  });

  test('returns null for an unusable timestamp', () => {
    assert.equal(currentHourLabel(NaN, 7200), null);
    assert.equal(currentHourLabel('now', 7200), null);
    assert.equal(currentHourLabel(null, 7200), null);
  });
});

describe('resolveChosenHour — carry-over (FR-010)', () => {
  test('keeps the previous label when the new day has it', () => {
    assert.equal(resolveChosenHour(hours(), '16:00'), '16:00');
    assert.equal(resolveChosenHour(hours(), '00:00'), '00:00');
    assert.equal(resolveChosenHour(hours(), '23:00'), '23:00');
  });

  test('the previous label wins over the fallback', () => {
    // The whole point of FR-010: comparing the same moment across days must not
    // be undone by the current hour reasserting itself on every day switch.
    assert.equal(resolveChosenHour(hours(), '16:00', '09:00'), '16:00');
  });
});

describe('resolveChosenHour — nearest-hour fallback (FR-010)', () => {
  test('falls back to the nearest hour when the previous one is absent', () => {
    const evening = hours(6, 18); // 18:00–23:00
    assert.equal(resolveChosenHour(evening, '16:00'), '18:00');
    assert.equal(resolveChosenHour(evening, '23:00'), '23:00');
    assert.equal(resolveChosenHour(evening, '02:00'), '18:00');
  });

  test('ties break to the earlier hour, deterministically', () => {
    // 12:00 is exactly two hours from both 10:00 and 14:00.
    const sparse = [{ time: '10:00' }, { time: '14:00' }];
    assert.equal(resolveChosenHour(sparse, '12:00'), '10:00');
  });

  test('a malformed previous label falls through to the fallback', () => {
    assert.equal(resolveChosenHour(hours(), 'lunchtime', '09:00'), '09:00');
    assert.equal(resolveChosenHour(hours(), 42, '09:00'), '09:00');
  });
});

describe('resolveChosenHour — first load and last resort', () => {
  test('uses the fallback when there is no previous label', () => {
    assert.equal(resolveChosenHour(hours(), null, '13:00'), '13:00');
    assert.equal(resolveChosenHour(hours(), undefined, '13:00'), '13:00');
  });

  test('the fallback is matched by nearest too, not exactly', () => {
    const evening = hours(6, 18);
    assert.equal(resolveChosenHour(evening, null, '09:00'), '18:00');
  });

  test('falls back to the first hour when nothing else resolves', () => {
    assert.equal(resolveChosenHour(hours()), '00:00');
    assert.equal(resolveChosenHour(hours(6, 18)), '18:00');
    assert.equal(resolveChosenHour(hours(), null, null), '00:00');
    assert.equal(resolveChosenHour(hours(), null, 'not-a-time'), '00:00');
  });

  test('returns null when there are no hours to choose from', () => {
    assert.equal(resolveChosenHour([]), null);
    assert.equal(resolveChosenHour([], '16:00'), null);
    assert.equal(resolveChosenHour([], '16:00', '09:00'), null);
    assert.equal(resolveChosenHour(null, '16:00'), null);
    assert.equal(resolveChosenHour('nope'), null);
  });
});

describe('resolveChosenHour — totality', () => {
  test('never names an hour that is not on offer', () => {
    // The guarantee the whole module exists for: a stale hour must not survive
    // a day switch or a data refresh (data-model §4).
    const cases = [
      [hours(), '16:00'],
      [hours(6, 18), '16:00'],
      [hours(24), 'nonsense'],
      [hours(1), '23:00'],
      [[{ time: '10:00' }, { time: '14:00' }], '12:00']
    ];

    for (const [list, previous] of cases) {
      const result = resolveChosenHour(list, previous, '09:00');
      assert.ok(
        labels(list).includes(result),
        `resolveChosenHour returned ${result}, which is not in ${labels(list).join(',')}`
      );
    }
  });

  test('tolerates entries with no usable time', () => {
    const ragged = [{ time: null }, { time: '10:00' }, {}, { time: 5 }];
    assert.equal(resolveChosenHour(ragged, '10:00'), '10:00');
    assert.equal(resolveChosenHour(ragged, '23:00'), '10:00');
    assert.equal(resolveChosenHour(ragged), '10:00');
  });

  test('returns null when no entry has a usable time', () => {
    assert.equal(resolveChosenHour([{ time: null }, {}]), null);
  });
});
