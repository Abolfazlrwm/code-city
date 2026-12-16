/** Browser smoke test of a running Code City: the dev server or the deployed site.
 *
 *   npm run smoke                                         (http://localhost:5173/)
 *   npm run smoke -- https://abolfazlrwm.github.io/code-city/
 *
 * Headless Chrome with software WebGL. Gallery checks must not touch the GitHub API
 * (requests to it are counted, and the gallery must need none). Exits non-zero on
 * the first failed check; timings are reported, not judged (software rendering).
 * SMOKE_GPU=1 renders on the machine's GPU instead: much faster, and still able to
 * record video when other work keeps the CPU busy (software WebGL then drops to about
 * one frame per second and the video encoder gets no frames).
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:5173/';
const results = [];
const github = /https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//;

const browser = await chromium.launch({
  channel: process.env.SMOKE_CHANNEL ?? 'chrome',
  headless: true,
  args:
    process.env.SMOKE_GPU === '1'
      ? ['--enable-gpu', '--ignore-gpu-blocklist']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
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
    const search = page.locator('.atlas-filter');
    const language = page
      .locator('.chip-row')
      .last()
      .getByRole('button', { name: /Python/ });
    await language.focus();
    await page.keyboard.press('Space');
    assert.equal(await language.evaluate((button) => button === document.activeElement), true);
    assert.equal(await language.getAttribute('aria-pressed'), 'true');
    await search.fill('Python  flask');
    assert.equal(await page.locator('.gallery-card').count(), 1);
    assert.equal(await page.textContent('.gallery-card-title'), 'pallets/flask');
    await page.click('.discover-clear');
    assert.equal(await search.evaluate((input) => input === document.activeElement), true);
    assert.equal(await search.inputValue(), '');
    assert.equal(await page.locator('.gallery-card').count(), cards);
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
    await page.setViewportSize({ width: 320, height: 760 });
    await load('#/gallery');
    await page.locator('.gallery-card').first().waitFor();
    await page.fill('.atlas-filter', 'وب Python');
    assert.equal(await page.locator('.gallery-card').count(), 2);
    const fits = await page
      .locator('.gallery-page')
      .evaluate((el) => el.scrollWidth <= el.clientWidth);
    assert.equal(
      fits,
      true,
      'The RTL gallery should fit a narrow phone without sideways scrolling',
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

  await session('v3 panels: architecture, quests, commits, photo', {}, async (page, load) => {
    await load('#/gallery/expressjs/express');
    await city(page);
    const opened = {};
    for (const [action, selector] of [
      ['architecture', '.explorer-panel'],
      ['quests', '.quest-panel'],
      ['timeline', '.timeline-panel'],
    ]) {
      await page.click(`button[data-action="${action}"]`);
      await page.locator(`${selector}:not([hidden])`).waitFor();
      opened[action] = (await page.locator(selector).innerText()).length;
      // Escape closes the panel that has focus.
      await page.keyboard.press('Escape');
      await page.locator(selector).waitFor({ state: 'hidden', timeout: 5000 });
    }
    await page.click('button[data-action="photo"]');
    await page.locator('.photo-bar:not([hidden])').waitFor();
    const chromeHidden = await page.evaluate(
      () => getComputedStyle(document.querySelector('.topbar')).display === 'none',
    );
    assert.ok(chromeHidden, 'photo mode hides the interface');
    await page.keyboard.press('Escape');
    return opened;
  });

  await session('shared session between two tabs', {}, async (page, load) => {
    await load('#/gallery/expressjs/express');
    await city(page);
    await page.click('button[data-action="together"]');
    await page.locator('#session-card:not([hidden])').waitFor();
    const invite = page.url();
    assert.match(invite, /[?&]session=[a-z0-9]+/);
    const other = await page.context().newPage();
    await other.goto(invite);
    await other.locator('#session-card:not([hidden])').waitFor({ timeout: 180_000 });
    const poll = { polling: 100, timeout: 20_000 };
    await page.waitForFunction(
      () => document.querySelectorAll('.session-person').length === 2,
      null,
      poll,
    );
    await other.close({ runBeforeUnload: true });
    await page.waitForFunction(
      () => document.querySelectorAll('.session-person').length === 1,
      null,
      poll,
    );
    return { invite: invite.replace(/session=[a-z0-9]+/, 'session=…') };
  });

  const embedded = await session('embed mode', {}, async (page, load) => {
    await load('#/gallery/expressjs/express?embed');
    await page.locator('.embed-badge:not([hidden])').waitFor({ timeout: 180_000 });
    const badge = await page.innerText('.embed-badge');
    assert.match(badge, /expressjs\/express/);
    assert.match(badge, /Snapshot of/);
    const topbar = await page.evaluate(
      () => getComputedStyle(document.querySelector('.topbar')).display,
    );
    assert.equal(topbar, 'none');
    return { badge: badge.replace(/\s+/g, ' ') };
  });
  assert.equal(embedded.length, 0, 'an embedded gallery city must not call GitHub');

  await session('graphics lost and restored', {}, async (page, load) => {
    await load('#/gallery/pallets/flask');
    await city(page);
    await page.evaluate(() => {
      const gl = document.querySelector('.stage-canvas').getContext('webgl2');
      window.__lose = gl.getExtension('WEBGL_lose_context');
      window.__lose.loseContext();
    });
    await page.locator('.status-card[data-tone="error"]').waitFor();
    const lost = await page.textContent('.status-card .card-title');
    await page.evaluate(() => window.__lose.restoreContext());
    await page.locator('.status-card').waitFor({ state: 'hidden' });
    // The city is drawn again: the canvas is not one flat colour.
    await page.waitForTimeout(500);
    const canvas = await page.locator('.stage-canvas').screenshot();
    const spread = await page.evaluate(async (base64) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${base64}`)).blob(),
      );
      const probe = new OffscreenCanvas(64, 64).getContext('2d');
      probe.drawImage(bitmap, 0, 0, 64, 64);
      const data = probe.getImageData(0, 0, 64, 64).data;
      let min = 255;
      let max = 0;
      for (let i = 0; i < data.length; i += 4) {
        const luma = (data[i] + data[i + 1] + data[i + 2]) / 3;
        min = Math.min(min, luma);
        max = Math.max(max, luma);
      }
      return max - min;
    }, canvas.toString('base64'));
    assert.ok(spread > 40, 'the restored canvas shows the city');
    return { lost, spread: Math.round(spread) };
  });

  await session('rate limit, missing and empty repositories', {}, async (page, load) => {
    const reset = Math.floor(Date.now() / 1000) + 1800;
    let calls = 0;
    await page.route(/https:\/\/api\.github\.com\//, (route) => {
      calls++;
      const path = new URL(route.request().url()).pathname;
      const json = (status, body, headers = {}) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*', ...headers },
          body: JSON.stringify(body),
        });
      if (path.startsWith('/repos/octo/limited'))
        return json(
          403,
          { message: 'API rate limit exceeded for 203.0.113.7.' },
          {
            'x-ratelimit-limit': '60',
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(reset),
            'access-control-expose-headers':
              'x-ratelimit-limit, x-ratelimit-remaining, x-ratelimit-reset',
          },
        );
      if (path === '/repos/octo/empty')
        return json(200, {
          name: 'empty',
          full_name: 'octo/empty',
          owner: { login: 'octo' },
          default_branch: 'main',
          private: false,
        });
      if (path.startsWith('/repos/octo/empty/'))
        return json(409, { message: 'Git Repository is empty.' });
      return json(404, { message: 'Not Found' });
    });
    const titleOf = async (hash) => {
      await load(hash);
      await page.locator('.status-card[data-tone="error"] .card-title').waitFor();
      return page.textContent('.status-card .card-title');
    };
    const missing = await titleOf('#/repo/octo/missing');
    assert.equal(missing, 'Repository not found');
    const empty = await titleOf('#/repo/octo/empty');
    assert.equal(empty, 'Empty repository');
    // Last: once the quota is known to be spent, the client stops asking GitHub.
    const limited = await titleOf('#/repo/octo/limited');
    const hints = await page.locator('.status-card .hint-list li').count();
    const body = await page.textContent('.status-card .card-text');
    assert.match(limited, /hourly limit/);
    assert.ok(hints >= 2, 'rate-limit hints');
    const before = calls;
    await load('#/repo/octo/another');
    await page.waitForTimeout(1500);
    const again = await page.textContent('.status-card[data-tone="error"] .card-title');
    assert.match(again, /hourly limit/);
    assert.equal(calls, before, 'no requests while the quota is known to be spent');
    return { missing, empty, limited, body, hints, again };
  });

  await session(
    'mobile panels',
    { mobile: true, viewport: { width: 390, height: 844 } },
    async (page, load) => {
      await load('#/gallery/expressjs/express');
      // The card is hidden until the city stands (and sits in the closed sheet on phones).
      await page
        .locator('.summary-card:not([hidden])')
        .waitFor({ state: 'attached', timeout: 180_000 });
      const widths = {};
      for (const [key, selector] of [
        ['a', '.explorer-panel'],
        ['q', '.quest-panel'],
        ['c', '.timeline-panel'],
      ]) {
        await page.keyboard.press(key);
        await page.locator(`${selector}:not([hidden])`).waitFor();
        const box = await page.locator(selector).boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= 390 + 1, `${selector} fits the screen`);
        widths[selector] = Math.round(box.width);
        await page.keyboard.press(key);
      }
      return widths;
    },
  );

  await session(
    'switching cities ends time travel started on the old one',
    {},
    async (page, load) => {
      await load('#/gallery/vitejs/vite');
      await city(page);
      // Press T while the next city is still loading: the old city's time travel must not survive.
      await page.evaluate(() => {
        window.location.hash = '#/gallery/sveltejs/svelte';
      });
      await page.keyboard.press('t');
      await page.waitForFunction(
        () =>
          document
            .querySelector('.summary-card .card-title')
            ?.textContent.includes('sveltejs/svelte'),
        null,
        { polling: 100, timeout: 180_000 },
      );
      await page.waitForTimeout(1500);
      const stale = await page.evaluate(() => {
        const bar = document.querySelector('.time-bar');
        return Boolean(bar) && !bar.hidden && getComputedStyle(bar).display !== 'none';
      });
      assert.equal(stale, false, 'no time bar from the previous city');
      return { stale };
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

// A browser without WebGL gets an explanation instead of a blank page.
const plain = await chromium.launch({
  channel: process.env.SMOKE_CHANNEL ?? 'chrome',
  headless: true,
  args: ['--disable-webgl', '--disable-3d-apis'],
});
try {
  const page = await plain.newPage();
  const started = Date.now();
  await page.goto(new URL('#/gallery/pallets/flask', base).href);
  await page.locator('.unsupported h2').waitFor({ timeout: 60_000 });
  const title = await page.textContent('.unsupported h2');
  assert.equal(title, 'This browser cannot show 3D');
  results.push({ name: 'no WebGL', ok: true, ms: Date.now() - started, title });
} catch (error) {
  results.push({
    name: 'no WebGL',
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  });
} finally {
  await plain.close();
}

for (const result of results) {
  const { name, ok, ...rest } = result;
  console.info(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(rest)}`);
}
if (results.some((result) => !result.ok)) process.exitCode = 1;
