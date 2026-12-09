/** Browser smoke test of a running Code City: the dev server or the deployed site.
 *
 *   npm run smoke                                         (http://localhost:5173/)
 *   npm run smoke -- https://abolfazlrwm.github.io/code-city/
 *
 * Headless Chrome with software WebGL. Gallery checks must not touch the GitHub API
 * (requests to it are counted, and the gallery must need none). Exits non-zero on
 * the first failed check; timings are reported, not judged (software rendering).
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:5173/';
const results = [];
const github = /https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//;

const browser = await chromium.launch({
  channel: process.env.SMOKE_CHANNEL ?? 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function session(name, options, body) {
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 1440, height: 900 },
    locale: options.locale ?? 'en-US',
    isMobile: options.mobile ?? false,
    hasTouch: options.mobile ?? false,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  await context.addInitScript(() => localStorage.setItem('codecity:onboarded', '1'));
  const page = await context.newPage();
  const errors = [];
  const traffic = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text()))
      errors.push(message.text());
  });
  page.on('request', (request) => {
    if (github.test(request.url())) traffic.push(request.url());
  });
  page.setDefaultTimeout(60_000);
  const started = Date.now();
  try {
    const detail = await body(page, (hash = '') => page.goto(new URL(hash, base).href));
    assert.deepEqual(errors, [], `${name}: page errors`);
    results.push({ name, ok: true, ms: Date.now() - started, github: traffic.length, ...detail });
  } catch (error) {
    results.push({
      name,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    await context.close();
  }
  return traffic;
}

const city = (page) => page.locator('.summary-card:not([hidden])').waitFor({ timeout: 180_000 });

try {
  const landing = await session('landing', {}, async (page, load) => {
    await load('#/');
    await page.locator('.landing-city').first().waitFor();
    const title = await page.textContent('.landing-title');
    const shelf = await page.locator('.landing-city').count();
    assert.ok(shelf >= 4, 'featured shelf');
    return { title, shelf };
  });
  assert.equal(landing.length, 0, 'the landing page must not call GitHub');

  const discover = await session('discover', {}, async (page, load) => {
    await load('#/gallery');
    await page.locator('.gallery-card').first().waitFor();
    const cards = await page.locator('.gallery-card').count();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gallery-plate')]
        .slice(0, 4)
        .every((i) => i.complete && i.naturalWidth > 0),
    );
    await page.selectOption('#discover-sort', 'complexity');
    const first = await page.textContent('.gallery-grid .gallery-card-title');
    return { cards, firstByComplexity: first };
  });
  assert.equal(discover.length, 0, 'Discover must not call GitHub');

  const explore = await session(
    'gallery city: insights, tour, passport, exports',
    {},
    async (page, load) => {
      await load('#/gallery/pallets/flask');
      await city(page);
      await page.click('button[data-action="insights"]');
      await page.locator('.insights-panel:not([hidden])').waitFor();
      const health = await page.textContent('.health-score');
      await page.keyboard.press('Escape');
      await page.click('button[data-action="tour"]');
      await page.locator('.tour-panel:not([hidden])').waitFor();
      const stops = await page.locator('.tour-mark').count();
      await page.click('.tour-exit');
      await page.click('button[data-action="card"]');
      await page.locator('.share-dialog[open]').waitFor();
      await page.waitForFunction(
        () => document.querySelector('.share-preview')?.naturalWidth === 1200,
      );
      const snippet = await page.inputValue('#share-code');
      await page.click('.share-dialog [data-command="screenshot"]');
      await page.locator('.card-dialog[open]').waitFor();
      await page.waitForFunction(
        () => document.querySelector('.card-dialog img.card-preview')?.naturalWidth > 0,
      );
      const screenshot = await page.evaluate(
        () => document.querySelector('.card-dialog img.card-preview').naturalWidth,
      );
      await page.click('.card-dialog .dialog-actions .button.ghost');
      await page.click('button[data-action="video"]');
      await page.locator('.card-dialog[open] video').waitFor({ timeout: 120_000 });
      const video = await page.evaluate(async () => {
        const element = document.querySelector('.card-dialog video');
        const blob = await (await fetch(element.src)).blob();
        return { type: blob.type, bytes: blob.size };
      });
      assert.ok(video.bytes > 10_000, 'the recording has content');
      return { health, stops, snippet, screenshotWidth: screenshot, video };
    },
  );
  assert.equal(explore.length, 0, 'a gallery city must not call GitHub');

  await session('persian RTL', { locale: 'fa-IR' }, async (page, load) => {
    await page.addInitScript(() =>
      localStorage.setItem('codecity:prefs', JSON.stringify({ locale: 'fa' })),
    );
    await load('#/gallery/redis/redis');
    await city(page);
    const dir = await page.evaluate(() => document.documentElement.dir);
    assert.equal(dir, 'rtl');
    return { dir, title: await page.title() };
  });

  await session(
    'mobile',
    { mobile: true, viewport: { width: 390, height: 844 } },
    async (page, load) => {
      await load('#/gallery/vitejs/vite');
      await page.locator('.summary-card').waitFor({ state: 'attached', timeout: 180_000 });
      await page.waitForFunction(() => document.querySelector('.stage-canvas')?.width > 0);
      return { canvas: await page.evaluate(() => document.querySelector('.stage-canvas').width) };
    },
  );

  await session('large city (golang/go, 16k files)', {}, async (page, load) => {
    const started = Date.now();
    await load('#/gallery/golang/go');
    await city(page);
    const files = await page.textContent('.key-figures dd');
    return { loadMs: Date.now() - started, files };
  });
} finally {
  await browser.close();
}

for (const result of results) {
  const { name, ok, ...rest } = result;
  console.info(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(rest)}`);
}
if (results.some((result) => !result.ok)) process.exitCode = 1;
