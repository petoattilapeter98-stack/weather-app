/**
 * Browser validation for the quickstart scenarios that need a rendered page.
 *
 * NOT part of `npm test`. That script globs `tests/*.test.js` (non-recursive),
 * so nothing here is picked up, and the README's "no install step" promise for
 * the unit suite stays true. This file needs Playwright and a Chromium build:
 *
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   sudo npx playwright install-deps chromium
 *   npm run serve                        # in another shell
 *   node tests/browser/quickstart.mjs
 *
 * Every scenario stubs the Open-Meteo response. The page otherwise fetches live
 * weather, which would make "is it warmer than yesterday" depend on the actual
 * weather — untestable. Stubbing also lets the edge cases (no previous reading,
 * a sub-degree difference) be reached on demand rather than waited for.
 *
 * Scenario ids map to specs/005-yesterday-comparison/quickstart.md.
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8000/';
const SHOTS = process.env.SHOT_DIR ?? '/tmp/weather-shots';

/** The element T013 is specified to create. Kept in one place so the harness and the task agree. */
const LINE = '.current__comparison';

// ---------------------------------------------------------------------------
// Fixture builder
// ---------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * A payload shaped like the real endpoint's.
 *
 * @param {object} opts
 * @param {boolean} opts.pastDay      prepend yesterday to daily+hourly, as `past_days=1` does
 * @param {number}  opts.currentTemp  the observation's temperature
 * @param {number|null} opts.yesterdayTemp  temperature at the matching hour yesterday
 * @param {number}  opts.hour         the observation's hour, 0-23
 */
function payload({ pastDay = true, currentTemp = 20, yesterdayTemp = 15, hour = 13 } = {}) {
  const today = new Date();
  const firstDay = pastDay ? -1 : 0;
  const dayCount = pastDay ? 8 : 7;

  const days = [];
  for (let i = 0; i < dayCount; i += 1) days.push(isoDate(addDays(today, firstDay + i)));

  const hours = [];
  for (const day of days) {
    for (let h = 0; h < 24; h += 1) hours.push(`${day}T${pad(h)}:00`);
  }

  // Yesterday's matching hour is the one value that matters; everything else is
  // filler chosen to be obviously synthetic if it ever surfaces in the UI.
  const yesterdayKey = `${isoDate(addDays(today, -1))}T${pad(hour)}:00`;
  const hourlyTemp = hours.map((t) => (t === yesterdayKey ? yesterdayTemp : 18));

  const per = (v) => days.map(() => v);
  const perHour = (v) => hours.map(() => v);

  return {
    latitude: 47.65,
    longitude: 18.32,
    utc_offset_seconds: 7200,
    timezone: 'Europe/Budapest',
    daily: {
      time: days,
      weather_code: per(3),
      temperature_2m_max: per(24),
      temperature_2m_min: per(12),
      apparent_temperature_max: per(25),
      apparent_temperature_min: per(11),
      precipitation_probability_max: per(10),
      precipitation_sum: per(0),
      wind_speed_10m_max: per(9),
      wind_direction_10m_dominant: per(180),
      uv_index_max: per(6),
      sunrise: days.map((d) => `${d}T05:30`),
      sunset: days.map((d) => `${d}T20:30`)
    },
    hourly: {
      time: hours,
      weather_code: perHour(3),
      temperature_2m: hourlyTemp,
      apparent_temperature: perHour(18),
      precipitation_probability: perHour(10),
      precipitation: perHour(0),
      wind_speed_10m: perHour(9),
      wind_direction_10m: perHour(180),
      relative_humidity_2m: perHour(50),
      uv_index: perHour(4)
    },
    current: {
      time: `${isoDate(today)}T${pad(hour)}:15`,
      interval: 900,
      weather_code: 0,
      temperature_2m: currentTemp,
      apparent_temperature: currentTemp + 1,
      relative_humidity_2m: 40,
      precipitation: 0,
      wind_speed_10m: 9,
      wind_direction_10m: 180,
      is_day: 1
    }
  };
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

const results = [];
let browser;

/** Fresh context per scenario: localStorage carries a 30-minute cache that would leak across them. */
async function withPage(fixture, viewport, fn) {
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.route('**://api.open-meteo.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture) })
  );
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

/**
 * Read the comparison line, failing immediately when it is absent.
 *
 * Without this, every scenario that reads the line blocks for the full locator
 * timeout before reporting the same "not implemented yet" fact, which makes a
 * pre-implementation run take minutes instead of seconds.
 */
async function lineText(page) {
  assert((await page.locator(LINE).count()) === 1, `no ${LINE} element`);
  return (await page.locator(LINE).innerText()).trim();
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch();

  // --- V0: baseline. Not in quickstart.md; proves the harness itself works. ---
  await scenario('V0', 'Harness baseline — panel renders from a stubbed payload', () =>
    withPage(payload({ currentTemp: 20, yesterdayTemp: 15 }), null, async (page) => {
      assert((await page.locator('.current').count()) === 1, 'no .current panel');
      const temp = await page.locator('.current__temp').innerText();
      assert(temp.includes('20°'), `hero temperature not from the fixture: ${temp}`);
      return `hero reads ${temp.replace(/\s+/g, ' ').trim()}`;
    })
  );

  // --- V6: the seven-day window must still start today (FR-012, the T004 risk) ---
  await scenario('V6', 'Seven days still start today under a past_days-shaped payload', () =>
    withPage(payload({ pastDay: true }), null, async (page) => {
      const dates = await page.locator('.forecast button.day').evaluateAll((els) =>
        els.map((e) => e.dataset.date)
      );
      const todayIso = isoDate(new Date());
      const todayFlags = await page.locator('.forecast button.day--today').count();
      assert(dates.length === 7, `expected 7 day tiles, got ${dates.length}`);
      assert(dates[0] === todayIso, `first tile is ${dates[0]}, expected today ${todayIso}`);
      assert(todayFlags === 1, `expected exactly 1 tile flagged today, got ${todayFlags}`);
      return `tiles ${dates[0]} … ${dates[6]}`;
    })
  );

  // --- V1: the line appears, warmer and colder ---
  await scenario('V1', 'Comparison line present, names magnitude and direction', () =>
    withPage(payload({ currentTemp: 20, yesterdayTemp: 15 }), null, async (page) => {
      await page.screenshot({ path: `${SHOTS}/v1-desktop.png`, fullPage: false });
      const text = await lineText(page);
      assert(/warmer/i.test(text), `expected "warmer" in: ${text}`);
      assert(/5°/.test(text), `expected a 5° magnitude in: ${text}`);
      assert(/at this time yesterday/i.test(text), `baseline not spelled out in: ${text}`);
      return text;
    })
  );

  await scenario('V1b', 'Colder direction', () =>
    withPage(payload({ currentTemp: 12, yesterdayTemp: 15 }), null, async (page) => {
      const text = await lineText(page);
      assert(/colder/i.test(text), `expected "colder" in: ${text}`);
      assert(/3°/.test(text), `expected a 3° magnitude in: ${text}`);
      return text;
    })
  );

  // --- V2: "about the same" below a whole degree ---
  await scenario('V2', 'Sub-degree difference reads "about the same", with no number', () =>
    withPage(payload({ currentTemp: 20.2, yesterdayTemp: 19.9 }), null, async (page) => {
      const text = await lineText(page);
      assert(/about the same/i.test(text), `expected "about the same" in: ${text}`);
      assert(!/\d/.test(text), `sentence must carry no digit, got: ${text}`);
      return text;
    })
  );

  // --- V3: rounding last, not rounding the operands ---
  await scenario('V3', 'Rounds the difference, not the operands (39.4 vs 38.6)', () =>
    withPage(payload({ currentTemp: 39.4, yesterdayTemp: 38.6 }), null, async (page) => {
      const hero = await page.locator('.current__temp').innerText();
      const text = await lineText(page);
      assert(hero.includes('39°'), `hero should display 39°, got ${hero}`);
      assert(/1°\s*warmer/i.test(text), `expected "1° warmer" though both show 39°, got: ${text}`);
      return `hero ${hero.replace(/\s+/g, ' ').trim()} · line "${text}"`;
    })
  );

  // --- V4: absent baseline means no element at all, and no reserved gap ---
  await scenario('V4', 'No previous reading — no line, no placeholder, no gap', async () => {
    // The control: the same panel *with* a baseline. Its height is the reference
    // the no-baseline case must come in under.
    const control = await withPage(payload({ currentTemp: 20, yesterdayTemp: 15 }), null, async (page) => ({
      height: (await page.locator('.current').boundingBox()).height,
      hasLine: (await page.locator(LINE).count()) === 1
    }));

    return withPage(payload({ currentTemp: 20, yesterdayTemp: null }), null, async (page) => {
      await page.screenshot({ path: `${SHOTS}/v4-no-baseline.png` });
      assert((await page.locator(LINE).count()) === 0, `${LINE} should not exist`);
      const body = await page.locator('.current').innerText();
      assert(!/yesterday/i.test(body), `panel still mentions yesterday: ${body}`);
      assert(!/–|--|unavailable/i.test(body.split('\n').slice(-1)[0] ?? ''), 'placeholder left behind');

      // The gap check is only meaningful once the line renders in the control.
      // Before implementation both panels are identical, and asserting on that
      // would report a failure the feature has not had a chance to cause yet.
      if (!control.hasLine) {
        throw new Error(
          'INCONCLUSIVE — no line in the control case either, so the no-gap check has no reference'
        );
      }
      const without = (await page.locator('.current').boundingBox()).height;
      assert(without < control.height, `panel kept a gap: ${without}px without vs ${control.height}px with`);
      return `panel ${without}px without the line vs ${control.height}px with — shrinks, no reserved space`;
    });
  });

  // --- V9: 320px ---
  await scenario('V9', '320px — no horizontal scroll, hero uncropped', () =>
    withPage(payload({ currentTemp: -12, yesterdayTemp: 3 }), { width: 320, height: 800 }, async (page) => {
      await page.screenshot({ path: `${SHOTS}/v9-320px.png`, fullPage: true });

      // Measure `body`, not `documentElement`, and do NOT use window.scrollTo.
      //
      // Two traps here, both of which produce a false failure:
      //
      //  1. `documentElement.scrollWidth` reads ~1055px at 320px wide, because
      //     the hourly strip's full 24-tile content propagates to the root's
      //     layout overflow. `body.scrollWidth` correctly reads 320.
      //  2. `window.scrollTo(9999, 0)` *does* move the page — to 735px. That is
      //     not a defect: layout.css:10 sets `overflow-x: hidden` on html/body,
      //     and per spec `hidden` clips for the user while remaining scrollable
      //     by script. No scrollbar appears and no touch or trackpad gesture
      //     moves it, which is what FR-016 actually promises a visitor.
      //
      // So: assert the containment mechanism is in place, and that nothing the
      // visitor needs sits outside the viewport.
      const box = await page.evaluate(() => ({
        bodyScroll: document.body.scrollWidth,
        rootOverflowX: getComputedStyle(document.documentElement).overflowX,
        scrollbar: window.innerWidth - document.documentElement.clientWidth
      }));
      assert(box.bodyScroll <= 320, `body overflows by ${box.bodyScroll - 320}px`);
      assert(box.rootOverflowX === 'hidden', `root overflow-x is "${box.rootOverflowX}", expected hidden`);
      assert(box.scrollbar === 0, `a horizontal scrollbar is present (${box.scrollbar}px)`);

      const hero = await page.locator('.current__temp').boundingBox();
      assert(hero.x >= 0 && hero.x + hero.width <= 320, `hero temperature clipped: ${JSON.stringify(hero)}`);
      assert(/-12°/.test(await page.locator('.current__temp').innerText()), 'negative hero value not rendered');

      assert((await page.locator(LINE).count()) === 1, `layout OK, but no ${LINE} element to check`);
      const line = await page.locator(LINE).boundingBox();
      assert(line.x >= 0 && line.x + line.width <= 320, 'comparison line overflows 320px');
      return `contained; hero ${Math.round(hero.width)}px and line ${Math.round(line.width)}px within 320px`;
    })
  );

  // --- V11: no new focus stops ---
  await scenario('V11', 'Comparison line adds no focus stop', () =>
    withPage(payload({ currentTemp: 20, yesterdayTemp: 15 }), null, async (page) => {
      const focusable = await page.locator('.current').evaluate(
        (el) => el.querySelectorAll('a[href],button,input,select,textarea,[tabindex]').length
      );
      assert(focusable === 0, `panel exposes ${focusable} focusable element(s)`);
      return 'panel contributes 0 focus stops';
    })
  );

  await browser.close();

  // -------------------------------------------------------------------------
  const width = Math.max(...results.map((r) => r.title.length));
  let failed = 0;
  console.log('');
  for (const r of results) {
    if (!r.pass) failed += 1;
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.title.padEnd(width)}  ${r.detail}`);
  }
  console.log(`\n${results.length - failed}/${results.length} passed. Screenshots in ${SHOTS}\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
