import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  readCache,
  readStaleCache,
  writeCache,
  CACHE_KEY,
  SCHEMA_VERSION,
  TTL_MS,
  MAX_PLACES
} from '../public/scripts/cache.js';
import { DEFAULT_PLACE, placeKey } from '../public/scripts/place.js';

/** The place every pre-006 test implicitly meant. */
const PLACE = DEFAULT_PLACE;

/** A second, unmistakably different place, for the isolation tests. */
const TOKYO = { name: 'Tokyo', country: 'Japan', region: 'Tokyo', latitude: 35.6895, longitude: 139.6917 };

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
    place: DEFAULT_PLACE,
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

/**
 * Seed one place's entry, in the pre-006 flat form.
 *
 * 006 moved the stored shape to a map of place -> entry, but every assertion
 * these tests make about versioning, expiry and malformed payloads is about the
 * *entry*, not about where it sits. Wrapping here keeps that coverage intact
 * and confines the shape change to the 006 suites at the end of the file.
 */
function seed(entry, place = PLACE) {
  const { schemaVersion, ...rest } = entry;
  return seedRecord({ schemaVersion, places: { [placeKey(place)]: rest } });
}

/** Seed the whole record verbatim, for shape tests that need the outer form. */
function seedRecord(record) {
  const storage = makeStorage({ [CACHE_KEY]: JSON.stringify(record) });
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

    writeCache(PLACE, makeForecastSet(NOW));

    const record = JSON.parse(storage.getItem(CACHE_KEY));
    const entry = record.places[placeKey(PLACE)];
    assert.equal(record.schemaVersion, SCHEMA_VERSION);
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

    assert.doesNotThrow(() => writeCache(PLACE, makeForecastSet()));
  });

  test('never throws when localStorage is absent entirely', () => {
    delete globalThis.localStorage;
    assert.doesNotThrow(() => writeCache(PLACE, makeForecastSet()));
  });

  test('never throws when even touching localStorage throws', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('access denied');
      }
    });

    assert.doesNotThrow(() => writeCache(PLACE, makeForecastSet()));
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

    const cached = readCache(PLACE, NOW);
    assert.ok(cached);
    assert.equal(cached.days.length, 7);
    assert.deepEqual(cached.place, DEFAULT_PLACE);
  });

  test('returns null once the entry has expired', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW - 1,
      forecastSet: makeForecastSet()
    });

    assert.equal(readCache(PLACE, NOW), null);
  });

  test('treats the expiry boundary as expired', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW,
      forecastSet: makeForecastSet()
    });

    assert.equal(readCache(PLACE, NOW), null);
  });

  test('returns null when nothing has been cached', () => {
    globalThis.localStorage = makeStorage();
    assert.equal(readCache(PLACE, NOW), null);
  });
});

describe('readStaleCache — the offline fallback', () => {
  test('returns an expired entry that readCache rejects', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: NOW - 60 * 60 * 1000,
      forecastSet: makeForecastSet(NOW - 2 * 60 * 60 * 1000)
    });

    assert.equal(readCache(PLACE, NOW), null, 'precondition: readCache rejects it');
    const stale = readStaleCache(PLACE);
    assert.ok(stale);
    assert.equal(stale.days.length, 7);
  });

  test('returns null when there is no entry at all', () => {
    globalThis.localStorage = makeStorage();
    assert.equal(readStaleCache(PLACE), null);
  });
});

describe('cache reads are defensive — a bad entry is a miss, never an error', () => {
  test('unparseable JSON reads as a miss', () => {
    globalThis.localStorage = makeStorage({ [CACHE_KEY]: '{not json' });
    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('a schemaVersion mismatch reads as a miss', () => {
    seed({
      schemaVersion: SCHEMA_VERSION + 1,
      expiresAt: NOW + 60_000,
      forecastSet: makeForecastSet()
    });
    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('a missing forecastSet reads as a miss', () => {
    seed({ schemaVersion: SCHEMA_VERSION, expiresAt: NOW + 60_000 });
    assert.equal(readCache(PLACE, NOW), null);
  });

  test('a forecastSet without seven days reads as a miss', () => {
    const short = makeForecastSet();
    short.days = short.days.slice(0, 3);
    seed({ schemaVersion: SCHEMA_VERSION, expiresAt: NOW + 60_000, forecastSet: short });
    assert.equal(readCache(PLACE, NOW), null);
  });

  test('a non-numeric expiresAt reads as a miss', () => {
    seed({
      schemaVersion: SCHEMA_VERSION,
      expiresAt: 'soon',
      forecastSet: makeForecastSet()
    });
    assert.equal(readCache(PLACE, NOW), null);
  });

  test('a JSON primitive instead of an object reads as a miss', () => {
    globalThis.localStorage = makeStorage({ [CACHE_KEY]: '"hello"' });
    assert.equal(readCache(PLACE, NOW), null);
  });

  test('a throwing getItem reads as a miss rather than propagating', () => {
    globalThis.localStorage = {
      getItem: () => {
        throw new Error('access denied');
      },
      setItem: () => {},
      removeItem: () => {}
    };

    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('an absent localStorage reads as a miss', () => {
    delete globalThis.localStorage;
    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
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

    assert.equal(readCache(PLACE, NOW), null, 'fresh v1 entry must not be served');
    assert.equal(readStaleCache(PLACE), null, 'stale v1 entry must not be served either');
  });

  test('a v1-shaped entry sitting under the v2 key is rejected on version', () => {
    // Belt and braces: even if a key collision happened, the version check
    // alone must discard it.
    seed({
      schemaVersion: 1,
      expiresAt: NOW + TTL_MS,
      forecastSet: makeForecastSet()
    });

    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('a round trip preserves the detail object on every day', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    const set = makeForecastSet();
    writeCache(PLACE, set);

    const readBack = readCache(PLACE, NOW);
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

    writeCache(PLACE, makeForecastSet());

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

    assert.equal(readCache(PLACE, NOW), null, 'fresh v4 entry must not be served');
    assert.equal(readStaleCache(PLACE), null, 'stale v4 entry must not be served either');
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

    assert.equal(readCache(PLACE, NOW), null, 'fresh v3 entry must not be served');
    assert.equal(readStaleCache(PLACE), null, 'stale v3 entry must not be served either');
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

    assert.equal(readCache(PLACE, NOW), null, 'fresh v2 entry must not be served');
    assert.equal(readStaleCache(PLACE), null, 'stale v2 entry must not be served either');
  });

  test('a v2 entry sitting under the current key is rejected by version, not by shape', () => {
    globalThis.localStorage = makeStorage({
      [CACHE_KEY]: JSON.stringify({
        schemaVersion: 2,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('hours survive the JSON round trip, including a zero and a null', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    writeCache(PLACE, makeForecastSet());

    const readBack = readCache(PLACE, NOW);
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
    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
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

    assert.equal(readCache(PLACE, NOW), null);
  });

  test('an entry whose current is null is kept and served, not rejected', () => {
    // The case this guards is an upstream outage: a perfectly good seven-day
    // forecast with no current block. Rejecting it would throw the whole
    // forecast away over a missing panel (data-model §5).
    const storage = makeStorage();
    globalThis.localStorage = storage;

    const set = makeForecastSet();
    set.current = null;
    writeCache(PLACE, set);

    const readBack = readCache(PLACE, NOW);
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
    writeCache(PLACE, set);

    const readBack = readCache(PLACE, NOW).current;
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
  test('the current version is 7, under the v7 key', () => {
    // Bumped by 006: the record became a map of place -> entry, and a v6 entry
    // carries no place at all (006 FR-016, data-model §5).
    assert.equal(SCHEMA_VERSION, 7);
    assert.equal(CACHE_KEY, 'tata-weather-forecast-v7');
  });

  test('a v5 entry under the old key is invisible to the reader', () => {
    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v5': JSON.stringify({
        schemaVersion: 5,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(PLACE, NOW), null, 'fresh v5 entry must not be served');
    assert.equal(readStaleCache(PLACE), null, 'stale v5 entry must not be served either');
  });

  test('a v5 entry sitting under the current key is rejected by version', () => {
    globalThis.localStorage = makeStorage({
      [CACHE_KEY]: JSON.stringify({
        schemaVersion: 5,
        expiresAt: NOW + TTL_MS,
        forecastSet: makeForecastSet()
      })
    });

    assert.equal(readCache(PLACE, NOW), null);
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
    writeCache(PLACE, set);

    const readBack = readCache(PLACE, NOW);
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
    writeCache(PLACE, set);

    assert.equal(
      readCache(PLACE, NOW).current.previousTemperature,
      0,
      'zero must survive as zero, not collapse to null'
    );
  });
});

// ---------------------------------------------------------------------------
// 006 — one record, many places
//
// The v7 record holds a map of place key -> entry, so two cities can each keep
// a saved copy inside the same TTL window. The rule that matters is negative:
// a miss for one place must never be answered with another place's data.
// ---------------------------------------------------------------------------

describe('cache — places are kept apart (006 FR-015, SC-009)', () => {
  function tokyoSet() {
    const set = makeForecastSet(NOW);
    set.place = TOKYO;
    set.utcOffsetSeconds = 32400;
    set.days[0].tempMax = 31.5;
    return set;
  }

  test('two places are stored side by side, each returning its own set', () => {
    globalThis.localStorage = makeStorage();

    writeCache(PLACE, makeForecastSet(NOW));
    writeCache(TOKYO, tokyoSet());

    assert.deepEqual(readCache(PLACE, NOW).place, DEFAULT_PLACE);
    assert.deepEqual(readCache(TOKYO, NOW).place, TOKYO);
    assert.equal(readCache(TOKYO, NOW).utcOffsetSeconds, 32400);
  });

  test('writing one place does not evict or overwrite the other', () => {
    globalThis.localStorage = makeStorage();

    writeCache(PLACE, makeForecastSet(NOW));
    writeCache(TOKYO, tokyoSet());
    writeCache(PLACE, makeForecastSet(NOW));

    assert.notEqual(readCache(TOKYO, NOW), null);
  });

  test('a miss for one place is a miss, not another place’s data', () => {
    globalThis.localStorage = makeStorage();
    writeCache(PLACE, makeForecastSet(NOW));

    assert.equal(readCache(TOKYO, NOW), null);
  });

  test('the stale path is scoped to the place too', () => {
    // The likeliest place for a cross-place leak to hide: the fallback fires
    // when the network already failed, so a wrong city would look like a
    // degraded answer rather than a bug.
    globalThis.localStorage = makeStorage();
    writeCache(PLACE, makeForecastSet(NOW - 2 * TTL_MS));

    assert.equal(readCache(TOKYO, NOW), null);
    assert.equal(readStaleCache(TOKYO), null);
    assert.notEqual(readStaleCache(PLACE), null);
  });

  test('an expired entry for one place does not expire the other', () => {
    globalThis.localStorage = makeStorage();
    writeCache(PLACE, makeForecastSet(NOW - 2 * TTL_MS));
    writeCache(TOKYO, tokyoSet());

    assert.equal(readCache(PLACE, NOW), null);
    assert.notEqual(readCache(TOKYO, NOW), null);
  });

  test('two places one decimal apart are different places', () => {
    const nearly = { ...TOKYO, latitude: 35.6896 };
    globalThis.localStorage = makeStorage();

    writeCache(TOKYO, tokyoSet());
    assert.equal(readCache(nearly, NOW), null);
  });

  test('searching the city already shown reuses its saved copy (research R6)', () => {
    // DEFAULT_PLACE and the geocoded Hungarian Tata carry identical coordinates,
    // so this must be a hit — otherwise the page silently spends a second
    // request and stores a duplicate entry.
    const geocodedTata = {
      name: 'Tata',
      country: 'Hungary',
      region: 'Komárom-Esztergom',
      latitude: 47.65289,
      longitude: 18.31838
    };
    globalThis.localStorage = makeStorage();
    writeCache(PLACE, makeForecastSet(NOW));

    assert.notEqual(readCache(geocodedTata, NOW), null);
  });
});

describe('cache — the record is bounded (006 research R7)', () => {
  function placeAt(index) {
    return { name: `P${index}`, country: 'X', region: null, latitude: index, longitude: index };
  }

  test('holds up to MAX_PLACES entries', () => {
    globalThis.localStorage = makeStorage();

    for (let index = 0; index < MAX_PLACES; index += 1) {
      writeCache(placeAt(index), makeForecastSet(NOW + index));
    }

    for (let index = 0; index < MAX_PLACES; index += 1) {
      assert.notEqual(readCache(placeAt(index), NOW), null, `place ${index} missing`);
    }
  });

  test('evicts the oldest when the bound is exceeded', () => {
    globalThis.localStorage = makeStorage();

    for (let index = 0; index < MAX_PLACES; index += 1) {
      writeCache(placeAt(index), makeForecastSet(NOW + index));
    }
    writeCache(placeAt(99), makeForecastSet(NOW + 1000));

    assert.equal(readCache(placeAt(0), NOW), null, 'oldest should have been evicted');
    assert.notEqual(readCache(placeAt(99), NOW), null, 'newest should be present');
    assert.notEqual(readCache(placeAt(1), NOW), null, 'second oldest should survive');
  });

  test('never evicts the place just written', () => {
    globalThis.localStorage = makeStorage();

    for (let index = 0; index < MAX_PLACES; index += 1) {
      writeCache(placeAt(index), makeForecastSet(NOW + 500));
    }
    // Written with the oldest timestamp of all, so a naive sort would drop it.
    writeCache(placeAt(99), makeForecastSet(NOW - 10_000));

    assert.notEqual(readCache(placeAt(99), NOW - 10_000), null);
  });

  test('stays within the bound however many places are written', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    for (let index = 0; index < MAX_PLACES * 3; index += 1) {
      writeCache(placeAt(index), makeForecastSet(NOW + index));
    }

    const record = JSON.parse(storage.getItem(CACHE_KEY));
    assert.equal(Object.keys(record.places).length, MAX_PLACES);
  });

  test('rewriting a place already stored does not grow the record', () => {
    const storage = makeStorage();
    globalThis.localStorage = storage;

    writeCache(PLACE, makeForecastSet(NOW));
    writeCache(PLACE, makeForecastSet(NOW + 1));

    const record = JSON.parse(storage.getItem(CACHE_KEY));
    assert.equal(Object.keys(record.places).length, 1);
  });
});

describe('cache — a v6 record is discarded, not migrated (006 FR-016)', () => {
  test('a v6-shaped record under the v7 key reads as a miss', () => {
    // The shape that would do real damage if read: no place, and Budapest's
    // offset, which would be applied to whatever city was on screen.
    seedRecord({
      schemaVersion: 6,
      expiresAt: NOW + 60_000,
      forecastSet: makeForecastSet(NOW)
    });

    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('a v6 record under the old v6 key is invisible', () => {
    globalThis.localStorage = makeStorage({
      'tata-weather-forecast-v6': JSON.stringify({
        schemaVersion: 6,
        expiresAt: NOW + 60_000,
        forecastSet: makeForecastSet(NOW)
      })
    });

    assert.equal(readCache(PLACE, NOW), null);
    assert.equal(readStaleCache(PLACE), null);
  });

  test('a v7 record whose places map is missing reads as a miss', () => {
    seedRecord({ schemaVersion: SCHEMA_VERSION });
    assert.equal(readCache(PLACE, NOW), null);
  });

  test('a places map that is an array reads as a miss', () => {
    seedRecord({ schemaVersion: SCHEMA_VERSION, places: [] });
    assert.equal(readCache(PLACE, NOW), null);
  });

  test('one corrupt place entry does not poison the others', () => {
    seedRecord({
      schemaVersion: SCHEMA_VERSION,
      places: {
        [placeKey(PLACE)]: { expiresAt: NOW + 60_000, forecastSet: makeForecastSet(NOW) },
        [placeKey(TOKYO)]: { expiresAt: 'soon', forecastSet: null }
      }
    });

    assert.equal(readCache(TOKYO, NOW), null);
    assert.notEqual(readCache(PLACE, NOW), null);
  });

  test('writing after a discarded record starts a clean one', () => {
    const storage = seedRecord({ schemaVersion: 6, expiresAt: NOW, forecastSet: {} });

    writeCache(PLACE, makeForecastSet(NOW));

    const record = JSON.parse(storage.getItem(CACHE_KEY));
    assert.equal(record.schemaVersion, SCHEMA_VERSION);
    assert.deepEqual(Object.keys(record.places), [placeKey(PLACE)]);
  });

  test('storage failures still degrade to a miss, per place', () => {
    globalThis.localStorage = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      }
    };

    assert.doesNotThrow(() => writeCache(TOKYO, makeForecastSet(NOW)));
    assert.equal(readCache(TOKYO, NOW), null);
    assert.equal(readStaleCache(TOKYO), null);
  });
});
