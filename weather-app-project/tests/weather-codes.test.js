import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { conditionFromCode, CATEGORIES } from '../public/scripts/weather-codes.js';

describe('CATEGORIES', () => {
  test('lists the eight sprite categories from research.md R3', () => {
    assert.deepEqual(
      [...CATEGORIES].sort(),
      [
        'clear',
        'cloudy',
        'fog',
        'partly-cloudy',
        'rain',
        'snow',
        'thunderstorm',
        'unknown'
      ].sort()
    );
  });
});

describe('conditionFromCode — WMO mapping table', () => {
  const expectations = [
    [0, 'clear'],
    [1, 'partly-cloudy'],
    [2, 'partly-cloudy'],
    [3, 'cloudy'],
    [45, 'fog'],
    [48, 'fog'],
    [51, 'rain'],
    [53, 'rain'],
    [55, 'rain'],
    [56, 'rain'],
    [57, 'rain'],
    [61, 'rain'],
    [63, 'rain'],
    [65, 'rain'],
    [66, 'rain'],
    [67, 'rain'],
    [71, 'snow'],
    [73, 'snow'],
    [75, 'snow'],
    [77, 'snow'],
    [80, 'rain'],
    [81, 'rain'],
    [82, 'rain'],
    [85, 'snow'],
    [86, 'snow'],
    [95, 'thunderstorm'],
    [96, 'thunderstorm'],
    [99, 'thunderstorm']
  ];

  for (const [code, category] of expectations) {
    test(`code ${code} maps to ${category}`, () => {
      assert.equal(conditionFromCode(code).category, category);
    });
  }

  test('every mapped code carries a non-empty English label', () => {
    for (const [code] of expectations) {
      const label = conditionFromCode(code).label;
      assert.equal(typeof label, 'string');
      assert.ok(label.length > 0, `code ${code} has an empty label`);
    }
  });

  test('labels preserve detail the sprite category cannot show', () => {
    // Drizzle and heavy rain share the `rain` sprite; the text must still differ.
    assert.notEqual(conditionFromCode(51).label, conditionFromCode(65).label);
    assert.equal(conditionFromCode(51).category, conditionFromCode(65).category);
  });
});

describe('conditionFromCode — fallback behaviour (FR-011)', () => {
  const badInputs = [
    ['null', null],
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['a string', '61'],
    ['an unmapped code', 999],
    ['a negative code', -1],
    ['a float', 3.5],
    ['an object', {}],
    ['Infinity', Number.POSITIVE_INFINITY]
  ];

  for (const [name, input] of badInputs) {
    test(`${name} falls back to the unknown category without throwing`, () => {
      const condition = conditionFromCode(input);
      assert.equal(condition.category, 'unknown');
      assert.equal(typeof condition.label, 'string');
      assert.ok(condition.label.length > 0);
    });
  }

  test('no argument at all still returns a valid condition', () => {
    assert.equal(conditionFromCode().category, 'unknown');
  });
});

describe('conditionFromCode — spriteId', () => {
  test('is always weather-${category}', () => {
    for (const code of [0, 1, 3, 45, 61, 71, 95, 999]) {
      const condition = conditionFromCode(code);
      assert.equal(condition.spriteId, `weather-${condition.category}`);
    }
  });

  test('resolves to a known category for every possible input', () => {
    for (let code = -5; code <= 120; code += 1) {
      const condition = conditionFromCode(code);
      assert.ok(
        CATEGORIES.includes(condition.category),
        `code ${code} produced unknown category ${condition.category}`
      );
    }
  });
});
