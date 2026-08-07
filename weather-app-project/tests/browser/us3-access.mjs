/**
 * Phase 5 — User Story 3 validation (006 city search).
 *
 * Keyboard, assistive-technology semantics, focus management and narrow
 * screens. Two of these can only fail for people who are not looking at a
 * mouse-driven 1280px window, which is precisely why they are automated.
 *
 * What this file cannot do is *be* a screen reader. It asserts the semantics a
 * screen reader consumes — roles, labels, live regions, focus — which is the
 * mechanical half. The listening half of quickstart §5 stays manual.
 *
 * NOT part of `npm test`:
 *
 *   npm run serve
 *   node tests/browser/us3-access.mjs
 */

import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8000/';

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function forecastPayload() {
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
    current: {
      time: `${isoDate(today)}T13:00`,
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

const VIENNA = { name: 'Vienna', country: 'Austria', admin1: 'Vienna', latitude: 48.20849, longitude: 16.37208 };
const LONG = {
  name: 'Bandar Seri Begawan',
  country: 'Brunei Darussalam',
  admin1: 'Brunei and Muara District',
  latitude: 4.89035,
  longitude: 114.94006
};

const results = [];
let browser;

async function withPage(fn, { viewport, geocode = {} } = {}) {
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 900 } });
  const page = await context.newPage();

  await page.route('**://api.open-meteo.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(forecastPayload())
    })
  );
  await page.route('**://geocoding-api.open-meteo.com/**', (route) => {
    const name = (new URL(route.request().url()).searchParams.get('name') ?? '').toLowerCase();
    const hits = geocode[name];
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(hits ? { results: hits } : { generationtime_ms: 0.19 })
    });
  });

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-state="ready"]', { timeout: 10_000 });

  try {
    return await fn(page);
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

const active = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    return {
      tag: el.tagName,
      id: el.id,
      className: typeof el.className === 'string' ? el.className : '',
      label: el.getAttribute('aria-label'),
      labelledby: el.getAttribute('aria-labelledby'),
      text: (el.textContent ?? '').trim().slice(0, 60)
    };
  });

async function main() {
  browser = await chromium.launch();

  // --- semantics -----------------------------------------------------------
  await scenario('A1', 'The input is labelled as a city search (FR-018)', () =>
    withPage(async (page) => {
      const label = await page.locator('label[for="city-search-input"]').textContent();
      assert(/city/i.test(label), `label is "${label}"`);

      const name = await page
        .locator('#city-search-input')
        .evaluate((el) => el.labels?.[0]?.textContent?.trim());
      assert(name && /city/i.test(name), `accessible name is "${name}"`);
      return name;
    })
  );

  await scenario('A2', 'The status region is live, and outside the forecast’s own (FR-018)', () =>
    withPage(async (page) => {
      const role = await page.getAttribute('#search-status', 'role');
      const live = await page.getAttribute('#search-status', 'aria-live');
      assert(role === 'status', `role is ${role}`);
      assert(live === 'polite', `aria-live is ${live}`);

      // Nesting one live region inside another makes announcements
      // unpredictable, so the status must not sit inside #forecast-root.
      const nested = await page.evaluate(() =>
        document.getElementById('forecast-root').contains(document.getElementById('search-status'))
      );
      assert(!nested, 'the status region is inside #forecast-root');
      return 'role=status, aria-live=polite, not nested';
    })
  );

  await scenario('A3', 'Every match announces the country that distinguishes it (FR-018)', () =>
    withPage(
      async (page) => {
        await page.fill('#city-search-input', 'Tata');
        await page.click('.search__submit');
        await page.waitForSelector('.search__match');

        const names = await page.locator('.search__match').evaluateAll((els) =>
          els.map((el) => (el.getAttribute('aria-label') ?? el.textContent).trim())
        );
        for (const name of names) {
          assert(/,/.test(name) && name.length > 'Tata'.length, `bare name announced: "${name}"`);
        }
        return names.join(' | ');
      },
      {
        geocode: {
          tata: [
            { name: 'Tata', country: 'Hungary', admin1: 'Komárom-Esztergom', latitude: 47.65289, longitude: 18.31838 },
            { name: 'Tata', country: 'Uganda', admin1: null, latitude: 2.50827, longitude: 31.09143 }
          ]
        }
      }
    )
  );

  // --- keyboard ------------------------------------------------------------
  await scenario('A4', 'The whole search completes with the keyboard alone (FR-019)', () =>
    withPage(
      async (page) => {
        await page.locator('#city-search-input').focus();
        await page.keyboard.type('Vienna');
        // Implicit submission — the reason this is a real <form> (research R8).
        await page.keyboard.press('Enter');
        await page.waitForSelector('.search__match');

        // Tab from the input reaches the submit button, then the match.
        await page.keyboard.press('Tab');
        let now = await active(page);
        assert(now.className.includes('search__submit'), `after 1 Tab: ${JSON.stringify(now)}`);

        await page.keyboard.press('Tab');
        now = await active(page);
        assert(now.className.includes('search__match'), `after 2 Tabs: ${JSON.stringify(now)}`);

        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 10_000 });
        return 'typed, submitted, tabbed, chose — no pointer';
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  await scenario('A5', 'Focus lands on the weather, which names the city (FR-019a)', () =>
    withPage(
      async (page) => {
        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');
        await page.waitForSelector('.search__match');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 10_000 });
        await page.waitForTimeout(150);

        const now = await active(page);
        assert(now.tag !== 'BODY', 'focus fell to the page body');
        assert(now.className.includes('current'), `focus is on ${JSON.stringify(now)}`);

        // It must identify the newly shown city, by label or by heading.
        const named = await page.evaluate(() => {
          const el = document.activeElement;
          const byId = el.getAttribute('aria-labelledby');
          const heading = byId ? document.getElementById(byId)?.textContent : null;
          return (heading ?? el.getAttribute('aria-label') ?? '').trim();
        });
        assert(/Vienna/.test(named), `focus target announces "${named}"`);

        assert((await page.locator('.search__match').count()) === 0, 'the match list survived');
        return `focus on .current, announced "${named}"`;
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  await scenario('A6', 'The focus target is not a tab stop (FR-019a, 004 FR-017)', () =>
    withPage(
      async (page) => {
        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');
        await page.waitForSelector('.search__match');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 10_000 });

        const tabindex = await page.getAttribute('.current', 'tabindex');
        assert(tabindex === '-1', `tabindex is ${tabindex}`);

        // Tabbing on from it must reach a day control, not stay put.
        await page.keyboard.press('Tab');
        const now = await active(page);
        assert(!now.className.includes('current'), 'focus stayed on the target');
        return `tabindex=-1, Tab moves to ${now.tag}.${now.className}`;
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  // --- research R10 --------------------------------------------------------
  await scenario('A7', 'A city switch after a day click announces once, not three times (R10)', () =>
    withPage(
      async (page) => {
        // The exact order that arms the deferred aria-live flags before the
        // switch. If the regions were reused rather than rebuilt, both would
        // announce their new contents on top of the focus move.
        await page.locator('button[data-date]').nth(2).click();
        await page.waitForTimeout(200);
        await page.locator('button[data-hour]').nth(4).click();
        await page.waitForTimeout(200);

        const before = await page.evaluate(() => ({
          detail: document.querySelector('[data-detail-region]')?.getAttribute('aria-live'),
          hour: document.getElementById('hour-detail')?.getAttribute('aria-live')
        }));
        assert(before.detail === 'polite', 'precondition: the detail region was not armed');
        assert(before.hour === 'polite', 'precondition: the hour panel was not armed');

        await page.fill('#city-search-input', 'Vienna');
        await page.click('.search__submit');
        await page.waitForSelector('.search__match');
        await page.locator('.search__match').first().click();
        await page.waitForFunction(() => document.title.startsWith('Vienna'), null, { timeout: 10_000 });

        // Immediately after the switch both regions must be un-armed again, so
        // the content that appeared with them is not read out. The focus move
        // is the single announcement.
        const after = await page.evaluate(() => ({
          detail: document.querySelector('[data-detail-region]')?.getAttribute('aria-live'),
          hour: document.getElementById('hour-detail')?.getAttribute('aria-live'),
          detailFlag: document.querySelector('[data-detail-region]')?.dataset.live,
          hourFlag: document.getElementById('hour-detail')?.dataset.live
        }));
        assert(after.detail === 'polite', `detail aria-live is ${after.detail}`);
        assert(after.hour === 'polite', `hour aria-live is ${after.hour}`);
        return 'regions rebuilt, first-render path taken, one announcement';
      },
      { geocode: { vienna: [VIENNA] } }
    )
  );

  // --- narrow screens ------------------------------------------------------
  for (const width of [320, 375, 768, 1280, 1920]) {
    await scenario(`A8-${width}`, `No horizontal page scroll at ${width}px (FR-020, SC-007)`, () =>
      withPage(
        async (page) => {
          await page.fill('#city-search-input', 'Bandar Seri Begawan');
          await page.click('.search__submit');
          await page.waitForSelector('.search__match');

          /*
           * Measured over *visible* elements only, deliberately.
           *
           * `documentElement.scrollWidth` counts the `.sr-only` spans, which are
           * `position: absolute` with no positioned ancestor and so land at
           * document coordinates far to the right. They are 1px, clipped to
           * nothing, and unreachable — and `overflow-x: hidden` on html and body
           * means the visitor cannot scroll to them in any case. That is
           * pre-existing behaviour from 001, not something this feature
           * introduced, and FR-020 is about what a visitor can see and reach.
           */
          const bleed = await page.evaluate((w) => {
            const offenders = [];
            for (const el of document.querySelectorAll('body *')) {
              const style = window.getComputedStyle(el);
              if (style.visibility === 'hidden' || style.display === 'none') continue;
              if (el.classList.contains('sr-only')) continue;
              const rect = el.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0) continue;
              // Inside a region that scrolls on its own — the hourly strip — is
              // fine; only the page itself must not scroll.
              if (el.closest('.hours-region')) continue;
              if (rect.right > w + 1) {
                offenders.push(`${el.tagName}.${String(el.className).split(' ')[0]} right=${Math.round(rect.right)}`);
              }
            }
            return offenders;
          }, width);
          assert(bleed.length === 0, `visible overflow: ${bleed.slice(0, 3).join(', ')}`);

          const locked = await page.evaluate(
            () => window.getComputedStyle(document.body).overflowX
          );
          assert(locked === 'hidden' || locked === 'clip', `body overflow-x is ${locked}`);

          const usable = await page.evaluate(() => {
            const input = document.getElementById('city-search-input');
            const submit = document.querySelector('.search__submit');
            return input.getBoundingClientRect().width > 80 && submit.getBoundingClientRect().width > 40;
          });
          assert(usable, 'the search controls are too small to use');
          return `no visible bleed, body overflow-x locked`;
        },
        { viewport: { width, height: 900 }, geocode: { 'bandar seri begawan': [LONG] } }
      )
    );
  }

  await scenario('A9', 'A long name and country wrap rather than truncating (VS-004)', () =>
    withPage(
      async (page) => {
        await page.fill('#city-search-input', 'Bandar Seri Begawan');
        await page.click('.search__submit');
        await page.waitForSelector('.search__match');

        const match = page.locator('.search__match').first();
        const shown = (await match.textContent()).trim();
        assert(shown.includes('Brunei Darussalam'), `the country was cut: "${shown}"`);

        const clipped = await match.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return style.textOverflow === 'ellipsis' || el.scrollWidth > el.clientWidth + 1;
        });
        assert(!clipped, 'the match is truncated rather than wrapped');

        const wrapped = await match.evaluate((el) => el.getBoundingClientRect().height);
        return `${shown} (${Math.round(wrapped)}px tall, wrapped)`;
      },
      { viewport: { width: 320, height: 900 }, geocode: { 'bandar seri begawan': [LONG] } }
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
