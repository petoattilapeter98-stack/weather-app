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
    days: Array.from({ length: 7 }, (_, index) => ({
      date: `2026-08-0${index + 1}`,
      isToday: index === 0,
      condition: { category: 'clear', label: 'Clear sky', spriteId: 'weather-clear' },
      tempMax: 30,
      tempMin: 20,
      isAvailable: true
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
