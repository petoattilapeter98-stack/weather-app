import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { resolveSelectedDate } from '../public/scripts/selection.js';

/** Seven consecutive days, as a ForecastSet holds them. */
function days(startDay = 1) {
  return Array.from({ length: 7 }, (_, index) => ({
    date: `2026-08-${String(startDay + index).padStart(2, '0')}`,
    isToday: index === 0,
    isAvailable: true
  }));
}

describe('resolveSelectedDate — the four rules', () => {
  test('with no previous date, selects the first day (FR-004)', () => {
    assert.equal(resolveSelectedDate(days()), '2026-08-01');
    assert.equal(resolveSelectedDate(days(), null), '2026-08-01');
    assert.equal(resolveSelectedDate(days(), undefined), '2026-08-01');
  });

  test('keeps a previous date that is still on offer (FR-015)', () => {
    assert.equal(resolveSelectedDate(days(), '2026-08-04'), '2026-08-04');
    assert.equal(resolveSelectedDate(days(), '2026-08-01'), '2026-08-01');
    assert.equal(resolveSelectedDate(days(), '2026-08-07'), '2026-08-07');
  });

  test('falls back to the first day when the previous date has rolled out', () => {
    // The day-rollover case: the week has advanced past the day the visitor
    // had selected, so it is no longer in the set.
    assert.equal(resolveSelectedDate(days(3), '2026-08-01'), '2026-08-03');
  });

  test('returns null when there are no days to choose from', () => {
    assert.equal(resolveSelectedDate([]), null);
    assert.equal(resolveSelectedDate([], '2026-08-01'), null);
  });
});

describe('resolveSelectedDate — a day with no data is still selectable (FR-011)', () => {
  test('an unavailable day can be the resolved selection', () => {
    const set = days();
    set[3].isAvailable = false;

    assert.equal(resolveSelectedDate(set, '2026-08-04'), '2026-08-04');
  });

  test('an unavailable first day is still the default selection', () => {
    const set = days();
    set[0].isAvailable = false;

    assert.equal(resolveSelectedDate(set), '2026-08-01');
  });
});

describe('resolveSelectedDate — totality', () => {
  test('never throws, whatever it is handed', () => {
    const junk = [null, undefined, 42, 'nope', {}, true, Symbol('x')];

    for (const bad of junk) {
      assert.doesNotThrow(() => resolveSelectedDate(bad), String(bad));
      assert.equal(resolveSelectedDate(bad), null, String(bad));
    }

    for (const bad of junk) {
      assert.doesNotThrow(() => resolveSelectedDate(days(), bad), String(bad));
    }
  });

  test('tolerates days that are missing or have an unusable date', () => {
    const malformed = [null, undefined, {}, { date: 42 }, { date: '2026-08-05' }];

    assert.doesNotThrow(() => resolveSelectedDate(malformed));
    // The first usable date wins; a junk entry must not become the selection.
    assert.equal(resolveSelectedDate(malformed), '2026-08-05');
    assert.equal(resolveSelectedDate(malformed, '2026-08-05'), '2026-08-05');
  });

  test('never returns a date that is not on offer', () => {
    const set = days();
    const dates = new Set(set.map((day) => day.date));

    for (const previous of ['1999-01-01', '', 'not-a-date', '2026-09-99']) {
      const resolved = resolveSelectedDate(set, previous);
      assert.ok(dates.has(resolved), `${previous} resolved to ${resolved}`);
    }
  });
});
