import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PLACE,
  placeKey,
  locationLabel,
  matchLabel,
  pageTitle,
  pageDescription,
  localTimeLabel
} from '../public/scripts/place.js';

/**
 * The Hungarian Tata exactly as the geocoding service returns it, reduced to
 * the six fields normalisation keeps. Verified live 2026-08-07 (research R6);
 * the coordinates are copied from that response, not from DEFAULT_PLACE.
 */
const GEOCODED_TATA = {
  name: 'Tata',
  country: 'Hungary',
  region: 'Komárom-Esztergom',
  latitude: 47.65289,
  longitude: 18.31838
};

const TOKYO = {
  name: 'Tokyo',
  country: 'Japan',
  region: 'Tokyo',
  latitude: 35.6895,
  longitude: 139.6917
};

/** A place the provider gave no admin1 for — common outside large countries. */
const NO_REGION = {
  name: 'Tata',
  country: 'Uganda',
  region: null,
  latitude: 2.50827,
  longitude: 31.09143
};

describe('placeKey — identity is coordinates (FR-015a)', () => {
  test('is the two coordinates, comma-separated, at full precision', () => {
    assert.equal(placeKey(DEFAULT_PLACE), '47.65289,18.31838');
    assert.equal(placeKey(TOKYO), '35.6895,139.6917');
  });

  test('preserves negative coordinates in both positions', () => {
    assert.equal(
      placeKey({ latitude: -12.0464, longitude: -77.0428 }),
      '-12.0464,-77.0428'
    );
  });

  test('does not round, truncate, or pad the precision it is given', () => {
    // The key must be derivable from the same digits the forecast URL sends,
    // or it could label data it disagrees with.
    assert.equal(placeKey({ latitude: 1.2345678, longitude: 9.8765432 }), '1.2345678,9.8765432');
    assert.equal(placeKey({ latitude: 47, longitude: 18 }), '47,18');
  });

  test('distinguishes two places that differ only in the last decimal', () => {
    assert.notEqual(
      placeKey({ latitude: 47.65289, longitude: 18.31838 }),
      placeKey({ latitude: 47.65288, longitude: 18.31838 })
    );
  });

  test('gives the same key to two places with equal coordinates and different names', () => {
    // Coordinates are identity; name and country are display attributes only.
    assert.equal(
      placeKey({ name: 'Tata', latitude: 47.65289, longitude: 18.31838 }),
      placeKey({ name: 'Somewhere else', latitude: 47.65289, longitude: 18.31838 })
    );
  });
});

describe('DEFAULT_PLACE', () => {
  test('has the same key as the geocoded Hungarian Tata (research R6)', () => {
    // The load-bearing equality of this feature. If it ever fails, searching for
    // the city already on screen silently stores a second cache entry and spends
    // a second request, with nothing visibly wrong.
    assert.equal(placeKey(DEFAULT_PLACE), placeKey(GEOCODED_TATA));
  });

  test('carries the coordinates the shipped forecast URL has always used', () => {
    assert.equal(DEFAULT_PLACE.latitude, 47.65289);
    assert.equal(DEFAULT_PLACE.longitude, 18.31838);
  });

  test('names Tata, Hungary, with its region', () => {
    assert.equal(DEFAULT_PLACE.name, 'Tata');
    assert.equal(DEFAULT_PLACE.country, 'Hungary');
    assert.equal(DEFAULT_PLACE.region, 'Komárom-Esztergom');
  });
});

describe('locationLabel — the masthead line', () => {
  test('is name and country, with no region (FR-002, FR-022)', () => {
    // Including the region here would rewrite the default page's location line
    // from "Tata, Hungary" before any visitor had searched.
    assert.equal(locationLabel(DEFAULT_PLACE), 'Tata, Hungary');
    assert.equal(locationLabel(TOKYO), 'Tokyo, Japan');
  });

  test('is unchanged from what the page shipped with, for the default place', () => {
    assert.equal(locationLabel(DEFAULT_PLACE), 'Tata, Hungary');
  });

  test('is identical whether or not the place carries a region', () => {
    assert.equal(locationLabel(NO_REGION), 'Tata, Uganda');
    assert.equal(locationLabel({ ...NO_REGION, region: 'Northern Region' }), 'Tata, Uganda');
  });
});

describe('matchLabel — one row of the results list (FR-006)', () => {
  test('includes the region when the provider supplied one', () => {
    assert.equal(matchLabel(DEFAULT_PLACE), 'Tata, Komárom-Esztergom, Hungary');
    assert.equal(matchLabel(TOKYO), 'Tokyo, Tokyo, Japan');
  });

  test('falls back to name and country when the region is null', () => {
    assert.equal(matchLabel(NO_REGION), 'Tata, Uganda');
  });

  test('treats an empty-string region as absent rather than rendering a gap', () => {
    assert.equal(matchLabel({ ...NO_REGION, region: '' }), 'Tata, Uganda');
  });

  test('distinguishes same-named places by what it shows (SC-002)', () => {
    // The four the spec names, each identifiable without knowing the others.
    const labels = [
      DEFAULT_PLACE,
      NO_REGION,
      { name: 'Tata', country: 'Morocco', region: 'Souss-Massa' },
      { name: 'Tata', country: 'Papua New Guinea', region: 'Central Province' }
    ].map(matchLabel);

    assert.equal(new Set(labels).size, labels.length);
  });

  test('never transliterates or strips what the provider returned', () => {
    // The page displays the provider's spelling exactly, diacritics and all —
    // even where its own `name` field is an English exonym (research R3).
    assert.equal(
      matchLabel({ name: 'Krakow', region: 'Lesser Poland', country: 'Poland' }),
      'Krakow, Lesser Poland, Poland'
    );
    assert.equal(
      matchLabel({ name: 'München', region: 'Bavaria', country: 'Germany' }),
      'München, Bavaria, Germany'
    );
  });
});

describe('page identity labels (FR-008a)', () => {
  test('the tab title names the place', () => {
    assert.equal(pageTitle(DEFAULT_PLACE), 'Tata Weather — 7-Day Forecast');
    assert.equal(pageTitle(TOKYO), 'Tokyo Weather — 7-Day Forecast');
  });

  test('the tab title is unchanged from what shipped, for the default place', () => {
    assert.equal(pageTitle(DEFAULT_PLACE), 'Tata Weather — 7-Day Forecast');
  });

  test('the description names the place and its country', () => {
    assert.equal(
      pageDescription(DEFAULT_PLACE),
      'The next seven days of weather for Tata, Hungary, in retro pixel art.'
    );
    assert.equal(
      pageDescription(TOKYO),
      'The next seven days of weather for Tokyo, Japan, in retro pixel art.'
    );
  });

  test('the observation stamp names the place, never a GMT offset (research R5)', () => {
    assert.equal(localTimeLabel(DEFAULT_PLACE), 'Tata local time');
    assert.equal(localTimeLabel(TOKYO), 'Tokyo local time');
    assert.doesNotMatch(localTimeLabel(TOKYO), /GMT/);
  });

  test('no identity label names Tata while another place is shown (SC-011)', () => {
    const labels = [
      pageTitle(TOKYO),
      pageDescription(TOKYO),
      locationLabel(TOKYO),
      matchLabel(TOKYO),
      localTimeLabel(TOKYO)
    ];

    for (const label of labels) {
      assert.doesNotMatch(label, /Tata/);
    }
  });
});
