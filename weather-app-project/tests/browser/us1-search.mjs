/**
 * T024 — User Story 1 validation (006 city search), quickstart §2, §3 and §4.
 *
 * Both hosts are stubbed: the forecast so the assertions do not depend on the
 * actual weather, and the geocoding search so the ambiguity and no-match cases
 * are reachable on demand. The stub also lets the request *count* be asserted,
 * which is how SC-003 and SC-010 are checked at all.
 *
 * NOT part of `npm test`. Prerequisites as tests/browser/quickstart.mjs:
 *
 *   npm run serve                        # in another shell
 *   node tests/browser/us1-search.mjs
 */

import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8000/';

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * A forecast payload. `hour` is the observation's wall-clock hour *in the
 * place's own zone*, which is the whole point of the §4 checks.
 */
function forecastPayload({ hour = 13, offset = 7200, zone = 'Europe/Budapest' } = {}) {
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
    timezone: zone,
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
  id: 2761369,
  name: 'Vienna',
  country: 'Austria',
  admin1: 'Vienna',
  latitude: 48.20849,
  longitude: 16.37208,
  timezone: 'Europe/Vienna'
};

const TOKYO = {
  id: 1850147,
  name: 'Tokyo',
  country: 'Japan',
  admin1: 'Tokyo',
  latitude: 35.6895,
  longitude: 139.6917,
  timezone: 'Asia/Tokyo'
};

/** The four the spec names, as the provider ranks them. */
const TATAS = [
  { name: 'Tata', country: 'Hungary', admin1: 'Komárom-Esztergom', latitude: 47.65289, longitude: 18.31838 },
  { name: 'Tata', country: 'Morocco', admin1: 'Souss-Massa', latitude: 29.74409, longitude: -7.973 },
  { name: 'Tata', country: 'Uganda', admin1: null, latitude: 2.50827, longitude: 31.09143 },
  { name: 'Tata', country: 'Papua New Guinea', admin1: null, latitude: -8.61667, longitude: 147.21667 }
];

const results = [];
let browser;

/**
 * A page with both hosts stubbed.
 *
 * `geocode` maps a lowercased query to the records to return; a query with no
 * entry gets the provider's real no-match body, which omits `results` entirely.
 */
async function withPage(fn, { geocode = {}, forecast = {}, timezoneId } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    ...(timezoneId ? { timezoneId } : {})
  });
  const page = await context.newPage();

  const forecastRequests = [];
  const searchRequests = [];

  await page.route('**://api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    forecastRequests.push(url);
    const lat = url.searchParams.get('latitude');
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(forecastPayload(forecast[lat] ?? {}))
    });
  });

  await page.route('**://geocoding-api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    searchRequests.push(url);
    const name = (url.searchParams.get('name') ?? '').toLowerCase();
    const hits = geocode[name];
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      // No `results` key at all when there is no match — the provider's real
      // shape, and the one that breaks the obvious implementation (research R2).
      body: JSON.stringify(hits ? { results: hits, generationtime_ms: 0.2 } : { generationtime_ms: 0.19 })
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

/** Type, submit, and wait for the results list or a status outcome. */
async function search(page, query) {
  await page.fill('#city-search-input', query);
  await page.click('.search__submit');
  await page.waitForFunction(
    () => document.getElementById('search-status')?.dataset.state !== 'searching',
    null,
    { timeout: 10_000 }
  );
}

async function main() {
  browser = await chromium.launch();

  // --- quickstart §2: the default ----------------------------------------
  await scenario('S1', 'Tata on load, and zero geocoding requests (SC-003, SC-005)', () =>
    withPage(async (page, { forecastRequests, searchRequests }) => {
      assert((await page.title()) === 'Tata Weather — 7-Day Forecast', 'tab title');
      assert((await text(page, '.masthead__location')) === 'Tata, Hungary', 'location line');
      assert(searchRequests.length === 0, `${searchRequests.length} geocoding requests on load`);
      assert(forecastRequests.length === 1, `${forecastRequests.length} forecast requests`);
      assert(await page.locator('#city-search-input').isVisible(), 'search bar not visible');
      return 'Tata, 0 searches, 1 forecast';
    })
  );

  // --- quickstart §3: search, disambiguate, switch ------------------------
  await scenario('S2', 'Searching "Tata" lists every match, none auto-selected (FR-005)', () =>
    withPage(
      async (page, { forecastRequests }) => {
        await search(page, 'Tata');
        const count = await page.locator('.search__match').count();
        assert(count === 4, `expected 4 matches, saw ${count}`);

        const labels = await page.locator('.search__match').allTextContents();
        assert(new Set(labels).size === 4, `matches not distinguishable: ${labels.join(' | ')}`);
        assert(labels[0].includes('Hungary'), `first match is "${labels[0]}"`);
        assert(labels[2] === 'Tata, Uganda', `region-less match is "${labels[2]}"`);

        // Nothing was selected, so nothing was fetched.
        assert(forecastRequests.length === 1, 'a match was auto-selected');
        assert((await text(page, '.masthead__location')) === 'Tata, Hungary', 'page moved');
        return labels.join(' | ');
      },
      { geocode: { tata: TATAS } }
    )
  );

  await scenario('S3', 'Choosing Vienna switches every surface (FR-008, FR-008a, SC-011)', () =>
    withPage(
      async (page, { forecastRequests }) => {
        await search(page, 'Vienna');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(
          () => document.title.startsWith('Vienna'),
          null,
          { timeout: 10_000 }
        );

        assert((await page.title()) === 'Vienna Weather — 7-Day Forecast', await page.title());
        assert((await text(page, '.masthead__title')) === 'Vienna Weather', 'masthead title');
        assert((await text(page, '.masthead__location')) === 'Vienna, Austria', 'location line');
        assert((await text(page, '.current__heading')) === 'Right now in Vienna', 'panel heading');

        const stamp = await text(page, '.current__observed');
        assert(/Vienna local time$/.test(stamp), `stamp is "${stamp}"`);

        const description = await page.getAttribute('meta[name="description"]', 'content');
        assert(description.includes('Vienna, Austria'), `description is "${description}"`);

        // SC-011: no surface still says Tata.
        const surfaces = [
          await page.title(),
          await text(page, '.masthead__title'),
          await text(page, '.masthead__location'),
          await text(page, '.current__heading'),
          stamp,
          description
        ];
        for (const surface of surfaces) {
          assert(!/Tata/.test(surface), `still names Tata: "${surface}"`);
        }

        // One extra forecast request, for the chosen place, and no more.
        assert(forecastRequests.length === 2, `${forecastRequests.length} forecast requests`);
        assert(
          forecastRequests[1].searchParams.get('latitude') === '48.20849',
          'wrong coordinates fetched'
        );
        assert(await page.locator('.search__match').count() === 0, 'match list not cleared');
        return 'all six surfaces renamed, 1 extra request';
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  await scenario('S4', 'A reload returns to Tata (FR-002, SC-005)', () =>
    withPage(
      async (page) => {
        await search(page, 'Vienna');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 10_000 });

        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('[data-state="ready"]');

        assert((await page.title()) === 'Tata Weather — 7-Day Forecast', await page.title());
        assert((await text(page, '.masthead__location')) === 'Tata, Hungary', 'location line');
        return 'back to Tata';
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  await scenario('S5', 'Searching the city already shown costs no request (research R6)', () =>
    withPage(
      async (page, { forecastRequests }) => {
        await search(page, 'Tata');
        await page.locator('.search__match').first().click();
        await page.waitForTimeout(500);

        // Same coordinates as DEFAULT_PLACE, so the cache key matches and the
        // saved copy is reused rather than duplicated.
        assert(forecastRequests.length === 1, `${forecastRequests.length} forecast requests`);
        return 'reused the saved copy';
      },
      { geocode: { tata: TATAS } }
    )
  );

  // --- quickstart §4: every time is the chosen city's ---------------------
  await scenario('S6', 'Tokyo shows Tokyo’s clock, not the visitor’s (FR-009, SC-004)', () =>
    withPage(
      async (page) => {
        await search(page, 'Tokyo');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Tokyo'), null, { timeout: 10_000 });

        const stamp = await text(page, '.current__observed');
        // The stub stamps the observation at 21:00 in Tokyo's own zone.
        assert(stamp.includes('21:00'), `stamp is "${stamp}"`);
        assert(/Tokyo local time$/.test(stamp), `stamp is "${stamp}"`);
        assert(!/GMT/.test(stamp), `stamp leaked an offset: "${stamp}"`);
        return stamp;
      },
      {
        geocode: { tokyo: [TOKYO] },
        forecast: { '35.6895': { hour: 21, offset: 32400, zone: 'Asia/Tokyo' } }
      }
    )
  );

  await scenario('S7', 'The same city reads identically from another timezone (SC-004)', () =>
    withPage(
      async (page) => {
        await search(page, 'Tokyo');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Tokyo'), null, { timeout: 10_000 });

        const stamp = await text(page, '.current__observed');
        // The browser is in Sydney. If the visitor's zone leaked into the
        // display, this would not read 21:00 — the defect no test run from
        // Hungary could ever catch.
        assert(stamp.includes('21:00'), `stamp under TZ=Australia/Sydney is "${stamp}"`);
        return `${stamp} (browser in Sydney)`;
      },
      {
        geocode: { tokyo: [TOKYO] },
        forecast: { '35.6895': { hour: 21, offset: 32400, zone: 'Asia/Tokyo' } },
        timezoneId: 'Australia/Sydney'
      }
    )
  );

  // --- SC-001 -------------------------------------------------------------
  await scenario('S8', 'Load to another city’s conditions in <15s and 3 interactions (SC-001)', () =>
    withPage(
      async (page) => {
        const started = Date.now();
        // Three interactions, and no more: type, submit, choose.
        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 15_000 });
        await page.waitForSelector('.current__heading');
        const elapsed = Date.now() - started;

        assert(elapsed < 15_000, `took ${elapsed}ms`);
        return `${elapsed}ms, 3 interactions`;
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  // --- request budget ------------------------------------------------------
  await scenario('S9', 'One forecast request per city; clicks after a switch cost none (SC-010)', () =>
    withPage(
      async (page, { forecastRequests, searchRequests }) => {
        await search(page, 'Vienna');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 10_000 });

        await page.locator('button[data-date]').nth(3).click();
        await page.locator('button[data-hour]').nth(5).click();
        await page.waitForTimeout(300);

        assert(forecastRequests.length === 2, `${forecastRequests.length} forecast requests`);
        assert(searchRequests.length === 1, `${searchRequests.length} search requests`);

        // FR-022: the panels behave the same for the new place, not just the
        // default one. T014's gate proves this for Tata only.
        const shape = await page.evaluate(() => ({
          days: document.querySelectorAll('button[data-date]').length,
          selected: document.querySelectorAll('.day--selected').length,
          detail: (document.querySelector('[data-detail-region]')?.textContent ?? '').trim().length,
          tiles: document.querySelectorAll('button[data-hour]').length,
          nowMarks: document.querySelectorAll('.hour--now').length,
          hourPanel: (document.getElementById('hour-detail')?.textContent ?? '').trim().length
        }));
        assert(shape.days === 7, `${shape.days} day buttons after the switch`);
        assert(shape.selected === 1, `${shape.selected} days marked selected`);
        assert(shape.detail > 0, 'the daily detail is empty after the switch');
        assert(shape.tiles === 24, `${shape.tiles} hour tiles after the switch`);
        assert(shape.hourPanel > 0, 'the hour panel is empty after the switch');
        return `2 forecasts, 1 search, clicks free; ${shape.days} days / ${shape.tiles} tiles intact`;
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
