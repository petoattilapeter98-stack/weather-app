/**
 * Phase 4 — User Story 2 validation (006 city search).
 *
 * Every scenario here is about what happens when a search does *not* simply
 * work: ambiguity, no match, a failed search, a failed forecast for a chosen
 * city, and input too short to send. The rule they share is negative and easy
 * to break — **the weather already on the page must be left exactly as it was**
 * (FR-010, FR-011, SC-006).
 *
 * NOT part of `npm test`. Prerequisites as tests/browser/quickstart.mjs:
 *
 *   npm run serve
 *   node tests/browser/us2-outcomes.mjs
 */

import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8000/';

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function forecastPayload({ hour = 13, offset = 7200 } = {}) {
  const today = new Date();
  const days = [-1, 0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, n));
  const dailyTime = days.map(isoDate);
  const hourlyTime = [];
  for (const day of days) {
    for (let h = 0; h < 24; h += 1) hourlyTime.push(`${isoDate(day)}T${pad(h)}:00`);
  }
  const n = hourlyTime.length;

  return {
    utc_offset_seconds: offset,
    current: {
      time: `${isoDate(today)}T${pad(hour)}:00`,
      weather_code: 0,
      temperature_2m: 24.4,
      apparent_temperature: 23.1,
      relative_humidity_2m: 44,
      precipitation: 0,
      wind_speed_10m: 9.2,
      wind_direction_10m: 210,
      is_day: 1
    },
    daily: {
      time: dailyTime,
      weather_code: dailyTime.map(() => 1),
      temperature_2m_max: dailyTime.map(() => 28),
      temperature_2m_min: dailyTime.map(() => 17),
      apparent_temperature_max: dailyTime.map(() => 29),
      apparent_temperature_min: dailyTime.map(() => 16),
      precipitation_probability_max: dailyTime.map(() => 10),
      precipitation_sum: dailyTime.map(() => 0),
      wind_speed_10m_max: dailyTime.map(() => 14),
      wind_direction_10m_dominant: dailyTime.map(() => 200),
      uv_index_max: dailyTime.map(() => 6),
      sunrise: dailyTime.map((d) => `${d}T05:30`),
      sunset: dailyTime.map((d) => `${d}T20:15`)
    },
    hourly: {
      time: hourlyTime,
      weather_code: Array(n).fill(1),
      temperature_2m: Array(n).fill(21),
      apparent_temperature: Array(n).fill(20),
      precipitation_probability: Array(n).fill(10),
      precipitation: Array(n).fill(0),
      wind_speed_10m: Array(n).fill(8),
      wind_direction_10m: Array(n).fill(200),
      relative_humidity_2m: Array(n).fill(50),
      uv_index: Array(n).fill(3)
    }
  };
}

const VIENNA = {
  name: 'Vienna',
  country: 'Austria',
  admin1: 'Vienna',
  latitude: 48.20849,
  longitude: 16.37208
};

const TATAS = [
  { name: 'Tata', country: 'Hungary', admin1: 'Komárom-Esztergom', latitude: 47.65289, longitude: 18.31838 },
  { name: 'Tata', country: 'Morocco', admin1: 'Souss-Massa', latitude: 29.74409, longitude: -7.973 },
  { name: 'Tata', country: 'Uganda', admin1: null, latitude: 2.50827, longitude: 31.09143 },
  { name: 'Tata', country: 'Papua New Guinea', admin1: null, latitude: -8.61667, longitude: 147.21667 }
];

const results = [];
let browser;

/**
 * @param {object} opts
 * @param {object} opts.geocode      lowercased query -> records
 * @param {'ok'|'abort'|'500'|'empty-body'|'slow'} opts.searchMode
 * @param {(url: URL) => boolean} opts.failForecastFor  coordinates to reject
 */
async function withPage(fn, { geocode = {}, searchMode = 'ok', failForecastFor = () => false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const forecastRequests = [];
  const searchRequests = [];

  await page.route('**://api.open-meteo.com/**', async (route) => {
    const url = new URL(route.request().url());
    forecastRequests.push(url);
    if (failForecastFor(url)) return route.abort('failed');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(forecastPayload())
    });
  });

  await page.route('**://geocoding-api.open-meteo.com/**', async (route) => {
    const url = new URL(route.request().url());
    searchRequests.push(url);

    if (searchMode === 'abort') return route.abort('failed');
    if (searchMode === '500') return route.fulfill({ status: 500, body: 'nope' });
    // The provider's real rate-limit behaviour: 200 with a zero-byte body, so
    // `response.ok` passes and `json()` throws (research R9).
    if (searchMode === 'empty-body') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '' });
    }
    if (searchMode === 'slow') await new Promise((r) => setTimeout(r, 1200));

    const name = (url.searchParams.get('name') ?? '').toLowerCase();
    const hits = geocode[name];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(hits ? { results: hits } : { generationtime_ms: 0.19 })
    });
  });

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-state="ready"]', { timeout: 10_000 });

  try {
    return await fn(page, { forecastRequests, searchRequests });
  } finally {
    await context.close();
  }
}

async function scenario(id, title, fn) {
  try {
    const detail = await fn();
    results.push({ id, title, pass: true, detail });
  } catch (error) {
    results.push({ id, title, pass: false, detail: error.message });
  }
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const text = async (page, selector) => (await page.locator(selector).textContent()).trim();
const statusState = (page) => page.getAttribute('#search-status', 'data-state');

async function search(page, query) {
  await page.fill('#city-search-input', query);
  await page.click('.search__submit');
  await page.waitForFunction(
    () => document.getElementById('search-status')?.dataset.state !== 'searching',
    null,
    { timeout: 12_000 }
  );
}

/** A fingerprint of the weather currently rendered, to prove it did not move. */
async function pageFingerprint(page) {
  return page.evaluate(() => ({
    title: document.title,
    location: document.querySelector('.masthead__location')?.textContent,
    heading: document.querySelector('.current__heading')?.textContent,
    temp: document.querySelector('.current__temperature')?.textContent,
    days: document.querySelectorAll('button[data-date]').length,
    state: document.getElementById('forecast-root')?.dataset.state
  }));
}

async function main() {
  browser = await chromium.launch();

  // --- ambiguity ----------------------------------------------------------
  await scenario('O1', 'Every match carries its country, and its region where there is one (FR-006)', () =>
    withPage(
      async (page) => {
        await search(page, 'Tata');
        const labels = await page.locator('.search__match').allTextContents();

        assert(labels.length === 4, `${labels.length} matches`);
        assert(labels[0] === 'Tata, Komárom-Esztergom, Hungary', labels[0]);
        assert(labels[1] === 'Tata, Souss-Massa, Morocco', labels[1]);
        // No region from the provider: the country alone still distinguishes it,
        // and no empty gap is rendered where the region would have been.
        assert(labels[2] === 'Tata, Uganda', labels[2]);
        assert(labels[3] === 'Tata, Papua New Guinea', labels[3]);
        for (const label of labels) assert(label !== 'Tata', 'a bare name was rendered');
        return labels.length + ' distinguishable';
      },
      { geocode: { tata: TATAS } }
    )
  );

  await scenario('O2', 'Two places alike in name and country are both shown (Edge Cases)', () =>
    withPage(
      async (page) => {
        await search(page, 'munchen');
        const labels = await page.locator('.search__match').allTextContents();
        assert(labels.length === 2, `${labels.length} matches — a duplicate was collapsed`);
        return labels.join(' | ');
      },
      {
        geocode: {
          munchen: [
            { name: 'Munich', country: 'Germany', admin1: 'Bavaria', latitude: 48.13743, longitude: 11.57549 },
            { name: 'München', country: 'Germany', admin1: 'Bavaria', latitude: 48.15, longitude: 11.5833 }
          ]
        }
      }
    )
  );

  // --- nothing found ------------------------------------------------------
  await scenario('O3', 'A no-match is stated plainly and moves nothing (FR-010, SC-006)', () =>
    withPage(async (page, { forecastRequests }) => {
      const before = await pageFingerprint(page);
      await search(page, 'asdfghjkl');

      assert((await statusState(page)) === 'empty', `state is ${await statusState(page)}`);
      const message = await text(page, '#search-status');
      assert(/no place found/i.test(message), `message is "${message}"`);
      assert(message.includes('asdfghjkl'), 'the message does not echo the query');

      const after = await pageFingerprint(page);
      assert(JSON.stringify(before) === JSON.stringify(after), 'the page changed');
      assert(forecastRequests.length === 1, 'a forecast was fetched for a no-match');
      assert((await page.locator('.search__match').count()) === 0, 'a match list was rendered');
      return message;
    })
  );

  // --- search failures ----------------------------------------------------
  for (const [id, mode, label] of [
    ['O4', 'abort', 'the network fails'],
    ['O5', '500', 'the provider returns an error status'],
    ['O6', 'empty-body', 'the provider rate-limits with an empty 200 (research R9)']
  ]) {
    await scenario(id, `A search is reported as failed when ${label} (FR-011)`, () =>
      withPage(
        async (page) => {
          const before = await pageFingerprint(page);
          await search(page, 'Vienna');

          assert((await statusState(page)) === 'failed', `state is ${await statusState(page)}`);
          const message = await text(page, '#search-status');
          assert(/couldn't complete/i.test(message), `message is "${message}"`);
          // No provider internals leak to the visitor.
          assert(!/\b(500|HTTP|JSON|token)\b/i.test(message), `message leaks detail: "${message}"`);

          const after = await pageFingerprint(page);
          assert(JSON.stringify(before) === JSON.stringify(after), 'the page changed');
          return message;
        },
        { searchMode: mode, geocode: { vienna: [VIENNA] } }
      )
    );
  }

  // --- a chosen city whose forecast fails ---------------------------------
  await scenario('O7', 'A failed forecast names the city and leaves the bar usable (FR-012)', () =>
    withPage(
      async (page) => {
        await search(page, 'Vienna');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(
          () => document.getElementById('search-status')?.dataset.state === 'failed',
          null,
          { timeout: 12_000 }
        );

        const message = await text(page, '#search-status');
        assert(message.includes('Vienna'), `message does not name the city: "${message}"`);

        // The page still shows Tata, and the bar still works.
        assert((await text(page, '.masthead__location')) === 'Tata, Hungary', 'Tata was replaced');
        assert(await page.locator('#city-search-input').isEnabled(), 'the input was disabled');

        await search(page, 'Tata');
        assert((await page.locator('.search__match').count()) > 0, 'a second search did not work');
        return message;
      },
      {
        geocode: { vienna: [VIENNA], tata: TATAS },
        failForecastFor: (url) => url.searchParams.get('latitude') === '48.20849'
      }
    )
  );

  // --- input that is not a search -----------------------------------------
  await scenario('O8', 'An empty submit requests nothing and changes nothing (US2 §5)', () =>
    withPage(async (page, { searchRequests }) => {
      const before = await pageFingerprint(page);

      for (const value of ['', '   ']) {
        await page.fill('#city-search-input', value);
        await page.click('.search__submit');
        await page.waitForTimeout(150);
      }

      assert(searchRequests.length === 0, `${searchRequests.length} requests were issued`);
      const status = await text(page, '#search-status');
      assert(status === '', `the status line said "${status}"`);
      const after = await pageFingerprint(page);
      assert(JSON.stringify(before) === JSON.stringify(after), 'the page changed');
      return 'silent, 0 requests';
    })
  );

  await scenario('O9', 'A single character is refused with an explanation (FR-004)', () =>
    withPage(async (page, { searchRequests }) => {
      await search(page, 'a');

      assert((await statusState(page)) === 'too-short', `state is ${await statusState(page)}`);
      const message = await text(page, '#search-status');
      assert(/2 characters/i.test(message), `message is "${message}"`);
      assert(searchRequests.length === 0, `${searchRequests.length} requests were issued`);
      return message;
    })
  );

  // --- in progress ---------------------------------------------------------
  await scenario('O10', 'A search in progress is visible while it runs (FR-013)', () =>
    withPage(
      async (page) => {
        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');

        await page.waitForFunction(
          () => document.getElementById('search-status')?.dataset.state === 'searching',
          null,
          { timeout: 3000 }
        );
        const message = await text(page, '#search-status');
        assert(message.length > 0, 'the in-progress state showed no text');

        // And it resolves rather than spinning forever.
        await page.waitForFunction(
          () => document.getElementById('search-status')?.dataset.state === 'ok',
          null,
          { timeout: 12_000 }
        );
        return message;
      },
      { searchMode: 'slow', geocode: { vienna: [VIENNA] } }
    )
  );

  // --- overlapping searches -----------------------------------------------
  await scenario('O11', 'When two searches overlap, the last one wins (FR-014)', () =>
    withPage(
      async (page) => {
        // The first is answered slowly, the second immediately; if the token
        // were missing, the slow first would land last and overwrite.
        await page.fill('#city-search-input', 'Tata');
        await page.click('.search__submit');
        await page.waitForTimeout(50);
        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');

        await page.waitForFunction(
          () => document.getElementById('search-status')?.dataset.state === 'ok',
          null,
          { timeout: 12_000 }
        );
        await page.waitForTimeout(1500);

        const labels = await page.locator('.search__match').allTextContents();
        assert(labels.length === 1, `${labels.length} matches — an earlier search landed`);
        assert(labels[0].includes('Vienna'), `showing "${labels[0]}"`);
        return labels[0];
      },
      { searchMode: 'slow', geocode: { tata: TATAS, vienna: [VIENNA] } }
    )
  );

  await scenario('O13', 'Picking a match then searching again: the late forecast is discarded (FR-014)', () =>
    withPage(
      async (page) => {
        // The half of FR-014 a token on the *search* alone would miss. The
        // forecast request is the slower of the two, so its late arrival is what
        // would replace a city the visitor had already moved on from.
        await search(page, 'Tata');
        await page.locator('.search__match').first().click();
        // Do not wait for it — search again while that forecast is in flight.
        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');

        await page.waitForFunction(
          () => document.getElementById('search-status')?.dataset.state === 'ok',
          null,
          { timeout: 12_000 }
        );
        await page.waitForTimeout(1500);

        const labels = await page.locator('.search__match').allTextContents();
        assert(labels.length === 1 && labels[0].includes('Vienna'), `showing ${labels.join('|')}`);
        // The page was not yanked back to a city the visitor abandoned.
        assert((await statusState(page)) === 'ok', `state is ${await statusState(page)}`);
        return 'the abandoned forecast never landed';
      },
      { searchMode: 'slow', geocode: { tata: TATAS, vienna: [VIENNA] } }
    )
  );

  // --- outcomes readable without colour ------------------------------------
  await scenario('O12', 'Each outcome is marked by more than colour (VS-003)', () =>
    withPage(
      async (page) => {
        const glyphs = {};
        for (const [query, expected] of [['asdfghjkl', 'empty'], ['a', 'too-short'], ['Vienna', 'ok']]) {
          await search(page, query);
          const state = await statusState(page);
          assert(state === expected, `${query} gave state ${state}`);
          glyphs[state] = await page.evaluate(() =>
            window
              .getComputedStyle(document.getElementById('search-status'), '::before')
              .getPropertyValue('content')
          );
          assert(
            glyphs[state] && glyphs[state] !== 'none' && glyphs[state] !== '""',
            `state ${state} has no non-colour marker`
          );
        }
        return Object.entries(glyphs).map(([k, v]) => `${k}=${v}`).join(' ');
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  await browser.close();

  let failed = 0;
  for (const { id, title, pass, detail } of results) {
    if (!pass) failed += 1;
    console.log(`${pass ? '✔' : '✖'} ${id}  ${title}${detail ? `\n     ${detail}` : ''}`);
  }
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
