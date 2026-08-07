import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  readCache,
  readStaleCache,
  writeCache,
  CACHE_KEY,
  SCHEMA_VERSION,
  TTL_MS
} from '../public/scripts/cache.js';

const NOW = Date.UTC(2026, 6, 31, 12, 0, 0);

/** Minimal in-memory localStorage stand-in. */
function makeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    _store: store
  };
}

function makeForecastSet(fetchedAt = NOW) {
  return {
    location: 'Tata, Hungary',
    sourceName: 'Open-Meteo',
    fetchedAt,
    utcOffsetSeconds: 7200,
    days: Array.from({ length: 7 }, (_, index) => ({
      date: `2026-08-0${index + 1}`,
      isToday: index === 0,
      condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
      tempMax: 30,
      tempMin: 20,
      isAvailable: true,
      // A deliberate mix: a real zero, a real value, and an absent one, so the
      // round-trip test proves JSON preserves all three distinctly.
      detail: {
        apparentMax: 29,
        apparentMin: 18,
        precipChance: 0,
        precipAmount: 0,
        windSpeedMax: 12,
        windDirection: 150,
        uvIndexMax: null,
        sunrise: '05:22',
        sunset: '20:23'
      },
      // Two hours are enough to prove the round trip; the same deliberate mix
      // of a zero and an absent value applies here (003).
      hours: [
        {
          time: '00:00',
          condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
          temperature: 21,
          apparent: 20,
          precipChance: 0,
          precipAmount: 0,
          windSpeed: 5,
          windDirection: 150,
          humidity: 60,
          uvIndex: 0
        },
        {
          time: '01:00',
          condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
          temperature: 20,
          apparent: 19,
          precipChance: 10,
          precipAmount: 0.5,
          windSpeed: 6,
          windDirection: 155,
          humidity: null,
          uvIndex: 0
        }
      ]
    }))
  };
}

function seed(entry) {
  const storage = makeStorage({ [CACHE_KEY]: JSON.stringify(entry) });
  globalThis.localStorage = storage;
  return storage;
}

let originalStorage;

beforeEach(() => {
  originalStorage = globalThis.localStorage;
});

afterEach(() => {
  globalThis.localStorage = originalStorage;
});

describe('writeCache', () => {
  test('stores a versioned entry with a 30-minute expiry', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    writeCache(makeForecastSet(NOW));

    const entry = JSON.parse(storage.getItem(CACHE_KEY));
    assert.equal(entry.schemaVersion, SCHEMA_VERSION);
    assert.equal(entry.expiresAt, NOW + TTL_MS);
    assert.equal(TTL_MS, 30 * 60 * 1000);
    assert.equal(entry.forecastSet.days.length, 7);
  });

  test('never throws when the store rejects the write (quota or private mode)', () => {
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('QuotaExceededError');
      },
      removeItem: () => {}
    };

    assert.doesNotThrow(() => writeCache(makeForecastSet()));
  });

  test('never throws when localStorage is absent entirely', () => {
    delete globalThis.localStorage;
    assert.doesNotThrow(() => writeCache(makeForecastSet()));
  });

  test('never throws when even touching localStorage throws', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('access denied');
      }
    });

    assert.doesNotThrow(() => writeCache(makeForecastSet()));
    delete globalThis.localStorage;
  });
});

describe('readCache — freshness', () => {
  test('returns the forecast while the entry is fresh', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW + 60_000,
      forecastSet: makeForecastSet()
    });

    const cached = readCache(NOW);
    assert.ok(cached);
    assert.equal(cached.days.length, 7);
    assert.equal(cached.location, 'Tata, Hungary');
  });

  test('returns null once the entry has expired', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW - 1,
      forecastSet: makeForecastSet()
    });

    assert.equal(readCache(NOW), null);
  });

  test('treats the expiry boundary as expired', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW,
      forecastSet: makeForecastSet()
    });

    assert.equal(readCache(NOW), null);
  });

  test('returns null when nothing has been cached', () => {
    globalThis.localStorage = makeStorage();
    assert.equal(readCache(NOW), null);
  });
});

describe('readStaleCache — the offline fallback', () => {
  test('returns an expired entry that readCache rejects', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW - 60 * 60 * 1000,
      forecastSet: makeForecastSet(NOW - 2 * 60 * 60 * 1000)
    });

    assert.equal(readCache(NOW), null, 'precondition: readCache rejects it');
    const stale = readStaleCache();
    assert.ok(stale);
    assert.equal(stale.days.length, 7);
  });

  test('returns null when there is no entry at all', () => {
    globalThis.localStorage = makeStorage();
    assert.equal(readStaleCache(), null);
  });
});

describe('cache reads are defensive — a bad entry is a miss, never an error', () => {
  test('unparseable JSON reads as a miss', () => {
    globalThis.localStorage = makeStorage({ [CACHE_KEY]: '{not json' });
    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });

  test('a schemaVersion mismatch reads as a miss', () => {
    seed({
      schemaVersion: SCHEMA_VERSION + 1,
      expiresAt: NOW + 60_000,
      forecastSet: makeForecastSet()
    });
    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });

  test('a missing forecastSet reads as a miss', () => {
    seed({ schemaVersion: SCHEMA_VERSION, expiresAt: NOW + 60_000 });
    assert.equal(readCache(NOW), null);
  });

  test('a forecastSet without seven days reads as a miss', () => {
    const short = makeForecastSet();
    short.days = short.days.slice(0, 3);
    seed({ schemaVersion: SCHEMA_VERSION, expiresAt: NOW + 60_000, forecastSet: short });
    assert.equal(readCache(NOW), null);
  });

  test('a non-numeric expiresAt reads as a miss', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: 'soon',
      forecastSet: makeForecastSet()
    });
    assert.equal(readCache(NOW), null);
  });

  test('a JSON primitive instead of an object reads as a miss', () => {
    globalThis.localStorage = makeStorage({ [CACHE_KEY]: '"hello"' });
    assert.equal(readCache(NOW), null);
  });

  test('a throwing getItem reads as a miss rather than propagating', () => {
    globalThis.localStorage = {
      getItem: () => {
        throw new Error('access denied');
      },
      setItem: () => {},
      removeItem: () => {}
    };

    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });

  test('an absent localStorage reads as a miss', () => {
    delete globalThis.localStorage;
    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });
});

// ---------------------------------------------------------------------------
// 002 — schema v2.
//
// Days now carry a `detail` object. A v1 entry has none, so reading it would
// show nine dashes for up to the full TTL — data that exists upstream but was
// cached before the feature shipped. Bumping the version discards those
// entries instead, which is the migration mechanism this module was built
// around (research R6).
// ---------------------------------------------------------------------------

describe('cache schema version (002)', () => {
  test('a v1 entry under the old key is invisible to the reader', () => {
    const v1Days = makeForecastSet().days.map((day) => {
      const { detail, ...withoutDetail } = day;
      return withoutDetail;
    });

    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v1': JSON.stringify({
        schemaVersion: 1,
        expiresAt: NOW + TTL_MS,
        forecastSet: { ...makeForecastSet(), days: v1Days }
      })
    });

    assert.equal(readCache(NOW), null, 'fresh v1 entry must not be served');
    assert.equal(readStaleCache(), null, 'stale v1 entry must not be served either');
  });

  test('a v1-shaped entry sitting under the v2 key is rejected on version', () => {
    // Belt and braces: even if a key collision happened, the version check
    // alone must discard it.
    seed({
      schemaVersion: 1,
      expiresAt: NOW + TTL_MS,
      forecastSet: makeForecastSet()
    });

    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });

  test('a round trip preserves the detail object on every day', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    const set = makeForecastSet();
    writeCache(set);

    const readBack = readCache(NOW);
    assert.notEqual(readBack, null);
    assert.equal(readBack.days.length, 7);
    for (const day of readBack.days) {
      assert.notEqual(day.detail, null);
      assert.equal(day.detail.precipChance, 0, 'a zero must survive the JSON round trip');
      assert.equal(day.detail.sunrise, '05:22');
      assert.equal(day.detail.uvIndexMax, null, 'a null must survive as null');
    }
  });

  test('writes under the current key and nowhere else', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    writeCache(makeForecastSet());

    assert.deepEqual([...storage._store.keys()], [CACHE_KEY]);
  });
});

// ---------------------------------------------------------------------------
// 003 — schema v3.
//
// Days now carry an `hours` array. A v2 entry has none, so reading it would
// show an empty strip for up to the full TTL — data that exists upstream but
// was cached before the feature shipped. Same discard-and-refetch mechanism as
// the v1 -> v2 bump; still no migration code (data-model §5).
// ---------------------------------------------------------------------------

describe('cache schema version (003)', () => {
  // Superseded by 004's v5 bump; the current-version assertion now lives in the
  // "schema v5" block at the end of this file, so there is one place to change
  // on the next bump rather than two that can disagree.

  test('a v4 entry under the old key is invisible to the reader', () => {
    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v4': JSON.stringify({
        schemaVersion: 4,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(NOW), null, 'fresh v4 entry must not be served');
    assert.equal(readStaleCache(), null, 'stale v4 entry must not be served either');
  });

  test('a v3 entry under the old key is invisible to the reader', () => {
    // The v3 -> v4 bump is the one that is *not* a shape change: a v3 entry has
    // the right shape but holds `best_match` temperatures, which run warm
    // overnight (research R9). Discarding it is the point — otherwise the fix
    // does not reach anyone holding a warm cache until the TTL expires.
    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v3': JSON.stringify({
        schemaVersion: 3,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(NOW), null, 'fresh v3 entry must not be served');
    assert.equal(readStaleCache(), null, 'stale v3 entry must not be served either');
  });

  test('a v2 entry under the old key is invisible to the reader', () => {
    const v2Days = makeForecastSet().days.map((day) => {
      const { hours, ...withoutHours } = day;
      return withoutHours;
    });

    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v2': JSON.stringify({
        schemaVersion: 2,
        expiresAt: NOW + TTL_MS,
        forecastSet: { ...makeForecastSet(), days: v2Days }
      })
    });

    assert.equal(readCache(NOW), null, 'fresh v2 entry must not be served');
    assert.equal(readStaleCache(), null, 'stale v2 entry must not be served either');
  });

  test('a v2 entry sitting under the current key is rejected by version, not by shape', () => {
    globalThis.localStorage = makeStorage({
      [CACHE_KEY]: JSON.stringify({
        schemaVersion: 2,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });

  test('hours survive the JSON round trip, including a zero and a null', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    writeCache(makeForecastSet());

    const readBack = readCache(NOW);
    assert.notEqual(readBack, null);
    assert.equal(readBack.utcOffsetSeconds, 7200);
    for (const day of readBack.days) {
      assert.equal(day.hours.length, 2);
      assert.equal(day.hours[0].time, '00:00');
      assert.equal(day.hours[0].precipAmount, 0, 'a zero must survive the round trip');
      assert.equal(day.hours[1].humidity, null, 'a null must survive as null');
    }
  });
});

// ---------------------------------------------------------------------------
// 004 — schema v5
// ---------------------------------------------------------------------------

describe('cache — schema v5 (004 FR-020, data-model §5)', () => {
  // Superseded by 005's v6 bump; the current-version assertion now lives in the
  // "schema version (005)" block at the end of this file, so there is one place
  // to change on the next bump rather than two that can disagree. The same move
  // 004 made on 003's assertion.

  test('retention is unchanged at 30 minutes', () => {
    // 004 answers the staleness question by disclosing the observation's age,
    // not by refetching more often (Constitution IV). If this assertion ever
    // fails, that trade was reopened without the spec being amended.
    assert.equal(TTL_MS, 30 * 60 * 1000);
  });

  test('a v4 entry is discarded rather than served (the bump is the migration)', () => {
    const storage = makeStorage({
      'tata-weather-forecast-v4': JSON.stringify({
        schemaVersion: 4,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });
    globalThis.localStorage = storage;

    // Wrong key and wrong version: nothing to read under either name.
    assert.equal(readCache(NOW), null);
    assert.equal(readStaleCache(), null);
  });

  test('a v5-keyed entry still declaring version 4 is rejected', () => {
    const storage = makeStorage({
      [CACHE_KEY]: JSON.stringify({
        schemaVersion: 4,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });
    globalThis.localStorage = storage;

    assert.equal(readCache(NOW), null);
  });

  test('an entry whose current is null is kept and served, not rejected', () => {
    // The case this guards is an upstream outage: a perfectly good seven-day
    // forecast with no current block. Rejecting it would throw the whole
    // forecast away over a missing panel (data-model §5).
    const storage = makeStorage();
    globalThis.localStorage = storage;

    const set = makeForecastSet();
    set.current = null;
    writeCache(set);

    const readBack = readCache(NOW);
    assert.notEqual(readBack, null);
    assert.equal(readBack.current, null);
    assert.equal(readBack.days.length, 7);
  });

  test('a current block survives the JSON round trip, zeros and nulls intact', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    const set = makeForecastSet();
    set.current = {
      time: '2026-07-31T12:00',
      condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
      isDay: false,
      temperature: 0,
      apparent: -3.5,
      windSpeed: 0,
      windDirection: 0,
      precipitation: 0,
      humidity: null
    };
    writeCache(set);

    const readBack = readCache(NOW).current;
    assert.equal(readBack.time, '2026-07-31T12:00');
    assert.equal(readBack.isDay, false, 'false must survive as false, not null');
    assert.equal(readBack.temperature, 0, 'a zero must survive the round trip');
    assert.equal(readBack.windSpeed, 0);
    assert.equal(readBack.humidity, null, 'a null must survive as null');
    assert.equal(readBack.apparent, -3.5);
  });
});

// ---------------------------------------------------------------------------
// 005 — schema v6
//
// `current` now carries `previousTemperature`. A v5 entry has the field missing
// entirely, which would render a panel that never shows the comparison line —
// indistinguishable from "yesterday's reading was genuinely unavailable", for up
// to the full TTL. That is the one outcome which has to mean what it says.
// ---------------------------------------------------------------------------

describe('cache schema version (005)', () => {
  test('the current version is 6, under the v6 key', () => {
    assert.equal(SCHEMA_VERSION, 6);
    assert.equal(CACHE_KEY, 'tata-weather-forecast-v6');
  });

  test('a v5 entry under the old key is invisible to the reader', () => {
    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v5': JSON.stringify({
        schemaVersion: 5,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(NOW), null, 'fresh v5 entry must not be served');
    assert.equal(readStaleCache(), null, 'stale v5 entry must not be served either');
  });

  test('a v5 entry sitting under the current key is rejected by version', () => {
    globalThis.localStorage = makeStorage({
      [CACHE_KEY]: JSON.stringify({
        schemaVersion: 5,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(NOW), null);
  });

  test('a null previousTemperature is kept and served, not treated as corruption', () => {
    // The ordinary state whenever the previous day is unavailable. Rejecting the
    // entry would cost a refetch on every load for a line that is optional.
    globalThis.localStorage = makeStorage();
    const set = makeForecastSet();
    set.current = {
      time: '2026-07-31T12:00',
      condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
      isDay: true,
      temperature: 20,
      apparent: 21,
      windSpeed: 5,
      windDirection: 180,
      precipitation: 0,
      humidity: 40,
      previousTemperature: null
    };
    writeCache(set);

    const readBack = readCache(NOW);
    assert.ok(readBack, 'entry must be served');
    assert.equal(readBack.current.previousTemperature, null);
  });

  test('previousTemperature survives the round trip, including a zero', () => {
    globalThis.localStorage = makeStorage();
    const set = makeForecastSet();
    set.current = {
      time: '2026-07-31T12:00',
      condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
      isDay: true,
      temperature: 0.5,
      apparent: 0,
      windSpeed: 0,
      windDirection: 0,
      precipitation: 0,
      humidity: 80,
      previousTemperature: 0
    };
    writeCache(set);

    assert.equal(
      readCache(NOW).current.previousTemperature,
      0,
      'zero must survive as zero, not collapse to null'
    );
  });
});
