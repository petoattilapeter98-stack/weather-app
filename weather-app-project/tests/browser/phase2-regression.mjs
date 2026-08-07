/**
 * T014 — the Phase 2 regression gate for 006 (city search).
 *
 * Phase 2 rewrote the cache into a per-place map, turned the forecast URL into
 * a function of a Place, and switched the request to `timezone=auto`. None of
 * that is supposed to be visible: the page must still be Tata's, behaving
 * exactly as it did before the feature. This file proves that, because "we
 * changed the storage layer and the request but nothing moved" is precisely the
 * claim a unit test cannot make.
 *
 * NOT part of `npm test` — that script globs `tests/*.test.js` non-recursively.
 * Same prerequisites as quickstart.mjs:
 *
 *   npm run serve                          # in another shell
 *   node tests/browser/phase2-regression.mjs
 */

import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8000/';

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** A payload shaped like the real endpoint's, for Tata. */
function payload({ hour = 13 } = {}) {
  const today = new Date();
  const days = [-1, 0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, n));
  const dailyTime = days.map(isoDate);

  const hourlyTime = [];
  for (const day of days) {
    for (let h = 0; h < 24; h += 1) hourlyTime.push(`${isoDate(day)}T${pad(h)}:00`);
  }

  const n = hourlyTime.length;
  return {
    utc_offset_seconds: 7200,
    timezone: 'Europe/Budapest',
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

const results = [];
let browser;

async function withPage(fn, { seed } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const requests = [];
  await page.route('**://api.open-meteo.com/**', (route) => {
    requests.push(route.request().url());
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload())
    });
  });

  if (seed) {
    await page.addInitScript(([key, value]) => {
      window.localStorage.setItem(key, value);
    }, seed);
  }

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-state="ready"]', { timeout: 10_000 });
  try {
    return await fn(page, requests);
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

async function main() {
  browser = await chromium.launch();

  // --- The page is still Tata's ------------------------------------------
  await scenario('R1', 'Masthead, title and panel all still say Tata', () =>
    withPage(async (page) => {
      assert(
        (await page.title()) === 'Tata Weather — 7-Day Forecast',
        `tab title is "${await page.title()}"`
      );
      // textContent, not innerText: the location line is uppercased by CSS, and
      // innerText reports the rendered form. The DOM text is what changed here.
      const heading = (await page.locator('.masthead__title').textContent()).trim();
      const location = (await page.locator('.masthead__location').textContent()).trim();
      assert(heading === 'Tata Weather', `masthead heading is "${heading}"`);
      // The line must NOT have gained the region — that would be a visible
      // change to a page this phase is required to leave alone.
      assert(location === 'Tata, Hungary', `location line is "${location}"`);

      const panel = (await page.locator('.current__heading').textContent()).trim();
      assert(panel === 'Right now in Tata', `panel heading is "${panel}"`);

      const stamp = (await page.locator('.current__observed').textContent()).trim();
      assert(/Tata local time$/.test(stamp), `observation stamp is "${stamp}"`);
      assert(!/GMT/.test(stamp), `stamp leaked a GMT offset: "${stamp}"`);
      return `${heading} / ${location} / ${panel}`;
    })
  );

  // --- The request is unchanged but for how the timezone is asked for ------
  await scenario('R2', 'Exactly one request, Tata coordinates, timezone=auto', () =>
    withPage(async (page, requests) => {
      assert(requests.length === 1, `expected 1 request, saw ${requests.length}`);
      const url = new URL(requests[0]);
      const p = url.searchParams;
      assert(p.get('latitude') === '47.65289', `latitude ${p.get('latitude')}`);
      assert(p.get('longitude') === '18.31838', `longitude ${p.get('longitude')}`);
      assert(p.get('timezone') === 'auto', `timezone ${p.get('timezone')}`);
      assert(p.get('models') === 'gfs_seamless', `models ${p.get('models')}`);
      assert(p.get('forecast_days') === '7', `forecast_days ${p.get('forecast_days')}`);
      assert(p.get('past_days') === '1', `past_days ${p.get('past_days')}`);
      return `1 request, ${p.get('daily').split(',').length} daily fields`;
    })
  );

  // --- The page still works -----------------------------------------------
  await scenario('R3', 'Seven days render, and selecting a day costs no request', () =>
    withPage(async (page, requests) => {
      const days = await page.locator('button[data-date]').count();
      assert(days === 7, `expected 7 day buttons, saw ${days}`);

      await page.locator('button[data-date]').nth(3).click();
      await page.waitForTimeout(200);
      assert(requests.length === 1, `day click cost a request (${requests.length} total)`);

      const detail = await page.locator('[data-detail-region]').innerText();
      assert(detail.trim().length > 0, 'detail region is empty after selecting a day');
      return `7 days, detail renders, still ${requests.length} request`;
    })
  );

  await scenario('R4', 'Hourly strip renders and an hour can be chosen', () =>
    withPage(async (page, requests) => {
      const tiles = await page.locator('button[data-hour]').count();
      assert(tiles > 0, 'no hour tiles rendered');

      await page.locator('button[data-hour]').nth(5).click();
      await page.waitForTimeout(200);
      assert(requests.length === 1, `hour click cost a request (${requests.length} total)`);

      const panel = await page.locator('#hour-detail').innerText();
      assert(panel.trim().length > 0, 'hour panel is empty after choosing an hour');
      return `${tiles} tiles, panel renders`;
    })
  );

  // --- The cache is the new shape, keyed by place -------------------------
  await scenario('R5', 'Writes a v7 record keyed by Tata’s coordinates', () =>
    withPage(async (page) => {
      const record = await page.evaluate(() => {
        const raw = window.localStorage.getItem('tata-weather-forecast-v7');
        return raw ? JSON.parse(raw) : null;
      });
      assert(record, 'no v7 record written');
      assert(record.schemaVersion === 7, `schemaVersion ${record.schemaVersion}`);
      const keys = Object.keys(record.places ?? {});
      assert(
        keys.length === 1 && keys[0] === '47.65289,18.31838',
        `place keys: ${JSON.stringify(keys)}`
      );
      return `v7, keyed ${keys[0]}`;
    })
  );

  // --- A stale-shaped entry must be discarded, not rendered ---------------
  await scenario('R6', 'A v6 entry is discarded and refetched, not shown', () =>
    withPage(
      async (page, requests) => {
        // The whole point of the version bump: a v6 set carries no place and
        // Budapest's offset, so rendering it against another city would be
        // silently wrong. It must cost a refetch instead.
        assert(requests.length === 1, `expected a refetch, saw ${requests.length} requests`);
        const record = await page.evaluate(() =>
          JSON.parse(window.localStorage.getItem('tata-weather-forecast-v7'))
        );
        assert(record.schemaVersion === 7, 'v6 entry was not replaced');
        return 'discarded, refetched, replaced with v7';
      },
      {
        seed: [
          'tata-weather-forecast-v7',
          JSON.stringify({
            schemaVersion: 6,
            expiresAt: Date.now() + 60_000,
            forecastSet: { location: 'Tata, Hungary', days: [] }
          })
        ]
      }
    )
  );

  // --- No console noise ----------------------------------------------------
  await scenario('R7', 'No console errors or warnings on a clean load', async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const noise = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') noise.push(msg.text());
    });
    page.on('pageerror', (error) => noise.push(String(error)));
    await page.route('**://api.open-meteo.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload())
      })
    );
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-state="ready"]', { timeout: 10_000 });
    await context.close();
    assert(noise.length === 0, `console noise: ${noise.join(' | ')}`);
    return 'clean';
  });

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
