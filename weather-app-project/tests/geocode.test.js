import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeSearch, searchPlaces, SEARCH_URL_BASE, MIN_QUERY_LENGTH, MAX_RESULTS } from '../public/scripts/geocode.js';
import { REQUEST_TIMEOUT_MS } from '../public/scripts/weather-api.js';

/** One record as the provider actually returns it, trimmed of nothing. */
function providerRecord(overrides = {}) {
  return {
    id: 3044083,
    name: 'Tata',
    latitude: 47.65289,
    longitude: 18.31838,
    elevation: 138.0,
    feature_code: 'PPLA2',
    country_code: 'HU',
    admin1_id: 3054819,
    admin2_id: 6690156,
    timezone: 'Europe/Budapest',
    population: 23217,
    postcodes: ['2890'],
    country_id: 719819,
    country: 'Hungary',
    admin1: 'Komárom-Esztergom',
    admin2: 'Tatabányai Járás',
    ...overrides
  };
}

describe('normalizeSearch — "nothing found" is a success, not a failure (research R2)', () => {
  test('an ABSENT results key is empty, not a throw', () => {
    // The single most likely defect in this feature. The provider answers a
    // nonsense query with HTTP 200 and `{"generationtime_ms":0.19}` — no
    // `results` key at all — so `json.results.length` throws a TypeError on the
    // most ordinary path there is, and the visitor is told the search failed
    // when in fact it succeeded and found nothing.
    const result = normalizeSearch({ generationtime_ms: 0.19825 });
    assert.equal(result.status, 'empty');
    assert.deepEqual(result.places, []);
  });

  test('an empty results array is the same outcome', () => {
    const result = normalizeSearch({ results: [], generationtime_ms: 0.2 });
    assert.equal(result.status, 'empty');
    assert.deepEqual(result.places, []);
  });

  test('a null results key is the same outcome', () => {
    assert.equal(normalizeSearch({ results: null }).status, 'empty');
  });

  test('empty never carries places, so no consumer can read a match from it', () => {
    assert.deepEqual(normalizeSearch({}).places, []);
  });
});

describe('normalizeSearch — well-formed results', () => {
  test('maps a record to a Place with exactly six fields', () => {
    const { status, places } = normalizeSearch({ results: [providerRecord()] });

    assert.equal(status, 'ok');
    assert.equal(places.length, 1);
    assert.deepEqual(places[0], {
      name: 'Tata',
      country: 'Hungary',
      region: 'Komárom-Esztergom',
      latitude: 47.65289,
      longitude: 18.31838
    });
  });

  test('discards the provider id, so it cannot become an identity (FR-015a)', () => {
    const [place] = normalizeSearch({ results: [providerRecord()] }).places;
    assert.equal(place.id, undefined);
    assert.equal(place.country_code, undefined);
    assert.equal(place.population, undefined);
    assert.equal(place.postcodes, undefined);
    assert.equal(place.elevation, undefined);
    assert.equal(place.timezone, undefined);
  });

  test('preserves the provider ranking order', () => {
    const { places } = normalizeSearch({
      results: [
        providerRecord({ country: 'Hungary' }),
        providerRecord({ country: 'Morocco', latitude: 29.74409, longitude: -7.973 }),
        providerRecord({ country: 'Uganda', latitude: 2.50827, longitude: 31.09143 })
      ]
    });

    assert.deepEqual(
      places.map((p) => p.country),
      ['Hungary', 'Morocco', 'Uganda']
    );
  });

  test('never deduplicates two places with the same name and country', () => {
    // "Munich" and "München" are separate records in Germany, and the provider
    // distinguishes them even when the page cannot (research R3, Edge Cases).
    const { places } = normalizeSearch({
      results: [
        providerRecord({ name: 'Tata', country: 'Sierra Leone', latitude: 8.1, longitude: -11.2 }),
        providerRecord({ name: 'Tata', country: 'Sierra Leone', latitude: 9.3, longitude: -12.4 })
      ]
    });

    assert.equal(places.length, 2);
  });

  test('keeps diacritics exactly as returned, transliterating nothing', () => {
    const { places } = normalizeSearch({
      results: [providerRecord({ name: 'München', admin1: 'Bavaria', country: 'Germany' })]
    });
    assert.equal(places[0].name, 'München');
  });

  test('preserves a genuine zero coordinate', () => {
    const { places } = normalizeSearch({
      results: [providerRecord({ latitude: 0, longitude: 0 })]
    });
    assert.equal(places[0].latitude, 0);
    assert.equal(places[0].longitude, 0);
  });
});

describe('normalizeSearch — the region is optional, the rest is not', () => {
  test('a missing admin1 becomes a null region, and the record is kept', () => {
    const { status, places } = normalizeSearch({
      results: [providerRecord({ admin1: undefined })]
    });
    assert.equal(status, 'ok');
    assert.equal(places[0].region, null);
    assert.equal(places[0].name, 'Tata');
  });

  test('a null admin1 becomes a null region', () => {
    const { places } = normalizeSearch({ results: [providerRecord({ admin1: null })] });
    assert.equal(places[0].region, null);
  });

  test('a non-string admin1 becomes a null region rather than rendering an object', () => {
    const { places } = normalizeSearch({ results: [providerRecord({ admin1: { id: 1 } })] });
    assert.equal(places[0].region, null);
  });

  for (const field of ['name', 'country']) {
    test(`a record with no ${field} is dropped`, () => {
      const result = normalizeSearch({ results: [providerRecord({ [field]: undefined })] });
      assert.equal(result.status, 'empty');
    });

    test(`a record with an empty ${field} is dropped`, () => {
      const result = normalizeSearch({ results: [providerRecord({ [field]: '   ' })] });
      assert.equal(result.status, 'empty');
    });
  }

  for (const field of ['latitude', 'longitude']) {
    test(`a record with a missing ${field} is dropped`, () => {
      const result = normalizeSearch({ results: [providerRecord({ [field]: undefined })] });
      assert.equal(result.status, 'empty');
    });

    test(`a record with a non-numeric ${field} is dropped`, () => {
      const result = normalizeSearch({ results: [providerRecord({ [field]: '47.65' })] });
      assert.equal(result.status, 'empty');
    });

    test(`a record with a non-finite ${field} is dropped`, () => {
      const result = normalizeSearch({ results: [providerRecord({ [field]: NaN })] });
      assert.equal(result.status, 'empty');
    });
  }

  test('one malformed record does not fail the rest of the list', () => {
    // The same per-field discipline detailFrom and hourlyFrom already apply: a
    // bad row costs itself, never the search.
    const { status, places } = normalizeSearch({
      results: [
        providerRecord({ country: 'Hungary' }),
        providerRecord({ name: null }),
        providerRecord({ country: 'Morocco', latitude: 29.74409, longitude: -7.973 })
      ]
    });

    assert.equal(status, 'ok');
    assert.equal(places.length, 2);
    assert.deepEqual(
      places.map((p) => p.country),
      ['Hungary', 'Morocco']
    );
  });

  test('a list of only malformed records is empty, not failed', () => {
    // The visitor's outcome is the same as a genuine no-match: nothing to pick.
    const result = normalizeSearch({ results: [{ nonsense: true }, {}] });
    assert.equal(result.status, 'empty');
  });

  test('a non-array results is a failure, not an empty result', () => {
    // Not a shape the contract permits, so it means the payload is wrong —
    // distinct from "the provider searched and found nothing".
    assert.equal(normalizeSearch({ results: 'Tata' }).status, 'failed');
    assert.equal(normalizeSearch({ results: { name: 'Tata' } }).status, 'failed');
  });
});

describe('normalizeSearch — unusable payloads fail (FR-011)', () => {
  test('a null or non-object payload fails', () => {
    for (const value of [null, undefined, 'text', 42, true]) {
      assert.equal(normalizeSearch(value).status, 'failed', `for ${String(value)}`);
    }
  });

  test('an array payload fails', () => {
    assert.equal(normalizeSearch([]).status, 'failed');
  });

  test('a provider error object fails rather than reading as empty', () => {
    assert.equal(
      normalizeSearch({ error: true, reason: 'Cannot initialize' }).status,
      'failed'
    );
  });

  test('a failed result carries no places at all', () => {
    assert.deepEqual(normalizeSearch(null).places, []);
  });
});

describe('SEARCH_URL_BASE — the contract (FR-003, FR-007, FR-021)', () => {
  test('targets the geocoding host the CSP was opened for (DC-001)', () => {
    const url = new URL(`${SEARCH_URL_BASE}&name=Tata`);
    assert.equal(url.origin, 'https://geocoding-api.open-meteo.com');
    assert.equal(url.pathname, '/v1/search');
  });

  test('caps results at ten, at the provider (FR-007)', () => {
    const url = new URL(`${SEARCH_URL_BASE}&name=Tata`);
    assert.equal(url.searchParams.get('count'), String(MAX_RESULTS));
    assert.equal(MAX_RESULTS, 10);
  });

  test('requests English and JSON (FR-021)', () => {
    const url = new URL(`${SEARCH_URL_BASE}&name=Tata`);
    assert.equal(url.searchParams.get('language'), 'en');
    assert.equal(url.searchParams.get('format'), 'json');
  });

  test('carries no credential', () => {
    assert.doesNotMatch(SEARCH_URL_BASE, /key|token|apikey|secret/i);
  });
});

describe('searchPlaces — the request (FR-003, FR-004, FR-011a)', () => {
  function okResponse(body) {
    return { ok: true, status: 200, json: async () => body };
  }

  test('never requests for a query under the minimum length (FR-004)', async () => {
    let called = false;
    const fetchImpl = async () => {
      called = true;
      return okResponse({ results: [] });
    };

    for (const query of ['', ' ', '   ', 'a', ' a ']) {
      const result = await searchPlaces(query, { fetchImpl });
      assert.equal(result.status, 'too-short', `for ${JSON.stringify(query)}`);
    }
    assert.equal(called, false, 'a request was issued for a too-short query');
    assert.equal(MIN_QUERY_LENGTH, 2);
  });

  test('trims the query before measuring and before sending', async () => {
    let sent;
    const fetchImpl = async (url) => {
      sent = url;
      return okResponse({ results: [providerRecord()] });
    };

    await searchPlaces('  Tata  ', { fetchImpl });
    assert.equal(new URL(sent).searchParams.get('name'), 'Tata');
  });

  test('encodes a query that needs it', async () => {
    let sent;
    const fetchImpl = async (url) => {
      sent = url;
      return okResponse({ results: [] });
    };

    await searchPlaces('Zürich am See', { fetchImpl });
    assert.equal(new URL(sent).searchParams.get('name'), 'Zürich am See');
    assert.ok(!sent.includes(' '), 'the raw space was not encoded');
  });

  test('returns matches on a well-formed response', async () => {
    const fetchImpl = async () => okResponse({ results: [providerRecord()] });
    const result = await searchPlaces('Tata', { fetchImpl });

    assert.equal(result.status, 'ok');
    assert.equal(result.places[0].name, 'Tata');
  });

  test('shares the forecast request’s 10-second bound (FR-011a)', async () => {
    let signal;
    const fetchImpl = async (_url, options) => {
      signal = options.signal;
      return okResponse({ results: [] });
    };

    await searchPlaces('Tata', { fetchImpl });
    assert.ok(signal, 'no abort signal was passed');
    assert.equal(REQUEST_TIMEOUT_MS, 10_000);
  });

  test('sends no custom headers, so no CORS preflight is triggered', async () => {
    let options;
    const fetchImpl = async (_url, opts) => {
      options = opts;
      return okResponse({ results: [] });
    };

    await searchPlaces('Tata', { fetchImpl });
    assert.equal(options.headers, undefined);
  });
});

describe('searchPlaces — the failure ladder (FR-011, research R9)', () => {
  test('a rejected fetch is a failure', async () => {
    const fetchImpl = async () => {
      throw new Error('offline');
    };
    assert.equal((await searchPlaces('Tata', { fetchImpl })).status, 'failed');
  });

  test('a timeout is a failure', async () => {
    const fetchImpl = async () => {
      throw new DOMException('The operation was aborted.', 'TimeoutError');
    };
    assert.equal((await searchPlaces('Tata', { fetchImpl })).status, 'failed');
  });

  test('a non-ok status is a failure', async () => {
    const fetchImpl = async () => ({ ok: false, status: 429, json: async () => ({}) });
    assert.equal((await searchPlaces('Tata', { fetchImpl })).status, 'failed');
  });

  test('a rate-limited empty body on a 200 is a failure, not a crash', async () => {
    // Observed live: the free tier sheds load with HTTP 200 and zero bytes, so
    // `response.ok` passes and `response.json()` throws. Only the third rung of
    // the ladder catches this one.
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected end of JSON input');
      }
    });

    assert.equal((await searchPlaces('Tata', { fetchImpl })).status, 'failed');
  });

  test('never retries a failure', async () => {
    // Retrying an empty 200 doubles the load against a provider that just said
    // it was shedding it, and FR-011 already has a correct visible outcome.
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      throw new Error('offline');
    };

    await searchPlaces('Tata', { fetchImpl });
    assert.equal(calls, 1);
  });

  test('issues exactly one request per submission (FR-003, SC-003)', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return okResponse({ results: [providerRecord()] });
    };

    await searchPlaces('Tata', { fetchImpl });
    assert.equal(calls, 1);
  });
});
