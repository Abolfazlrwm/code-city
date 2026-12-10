/** Cross-engine acceptance of the first visit. Only packaged gallery data is allowed.
 * npm run launch:check -- <preview or Pages URL> [chromium|firefox|webkit]
 * Install Playwright's pinned Firefox and WebKit first; Chromium uses installed Chrome.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:4173/';
const engines = { chromium, firefox, webkit };
const selected = process.argv[3] ? [process.argv[3]] : Object.keys(engines);
for (const name of selected) {
  const engine = engines[name];
  assert.ok(engine, `Unknown browser: ${name}`);
  const browser = await engine.launch(name === 'chromium' ? { channel: 'chrome' } : {});
  try {
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
      locale: 'en-US',
      ...(process.env.DEMO_VIDEO
        ? { recordVideo: { dir: '.artifacts/launch-demo', size: { width: 1280, height: 800 } } }
        : {}),
    });
    const requests = [];
    await context.route(
      /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//,
      async (route) => {
        requests.push(route.request().url());
        await route.abort();
      },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base);
    const input = page.locator('#landing-input');
    await input.fill('not a repository');
    await input.press('Enter');
    assert.equal(await input.getAttribute('aria-invalid'), 'true');
    assert.ok(await page.locator('#landing-error').innerText());
    await input.fill('pallets/flask');
    assert.equal(await page.locator('#landing-error').innerText(), '');

    await page.locator('.landing-city').first().waitFor();
    // Reduced-motion visitors see stills unless they explicitly start a recording.
    assert.equal(
      await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .some((entry) => entry.name.includes('/media/atlas/')),
      ),
      false,
    );
    await page.locator('.film-open').click();
    const room = page.locator('.film-room[open]');
    await room.waitFor();
    assert.equal(await room.locator('video').count(), 0);
    if (name === 'chromium') {
      const orbit = '**/media/atlas/orbit.mp4';
      await page.route(orbit, (route) => route.abort());
      await room.locator('.film-play').click();
      await page.waitForFunction(() =>
        Boolean(document.querySelector('.film-status')?.textContent),
      );
      assert.equal(await room.locator('.film-play').isVisible(), true);
      await page.unroute(orbit);
    }
    for (const index of [0, 1]) {
      await room.locator('.film-chapter').nth(index).click();
      await room.locator('.film-play').click();
      await page.waitForFunction(() => {
        const video = document.querySelector('.film-frame video');
        return video && video.videoWidth > 0 && video.currentTime > 0.2;
      });
    }
    await room.locator('.film-chapter').nth(2).click();
    await room.locator('.film-play').click();
    await page.waitForFunction(
      () => document.querySelector('.film-frame img[src$="history.webp"]')?.naturalWidth > 0,
    );
    await room.locator('.film-play').click();
    await page.keyboard.press('Escape');
    await room.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.film-frame video,.film-frame img').count(), 0);
    assert.equal(
      await page.locator('.film-open').evaluate((el) => el === document.activeElement),
      true,
    );
    const tour = page.locator('.landing-links a').filter({ hasText: 'Try a sample tour' });
    await tour.focus();
    await page.keyboard.press('Enter');
    await page.locator('.tour-panel:not([hidden])').waitFor();
    assert.ok((await page.locator('.tour-mark').count()) > 1);
    await page.locator('.tour-exit').click();
    await page.locator('button[data-action="insights"]').click();
    await page.locator('.insights-panel:not([hidden])').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.locale-button').click();
    await page.waitForFunction(() => document.documentElement.dir === 'rtl');
    await page.reload();
    await page.locator('.summary-card:not([hidden])').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), 'fa');
    // A tour link starts the tour again on reload. Dismiss it if the route retained it.
    if (await page.locator('.tour-exit').isVisible()) await page.locator('.tour-exit').click();
    await page.locator('button[data-action="card"]').click();
    const link = page.locator('.share-dialog[open] a.primary[download]');
    await link.waitFor();
    const downloading = page.waitForEvent('download');
    await link.click();
    const download = await downloading;
    assert.equal(await download.failure(), null);
    const bytes = await readFile(await download.path());
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.deepEqual(requests, [], 'gallery called GitHub');
    assert.deepEqual(errors, []);
    console.log(
      `${name} ${browser.version()}: PASS (sample tour, Insights, RTL reload, ${bytes.length}-byte PNG; no GitHub requests)`,
    );
    await context.close();
    // Interrupt the renderer (not the shell). Retry must keep the requested city.
    if (name === 'chromium') {
      const recovery = await browser.newContext({ locale: 'en-US' });
      const tab = await recovery.newPage();
      const chunk = /\/assets\/sceneRuntime-[^/]+\.js$/;
      await tab.route(chunk, (route) => route.abort());
      await tab.goto(new URL('#/gallery/pallets/flask', base).href);
      const heading = tab.locator('.unsupported h2');
      await heading.waitFor();
      assert.equal(await heading.innerText(), 'Part of Code City could not be loaded');
      await tab.unroute(chunk);
      await tab.locator('.unsupported button.primary').click();
      await tab.locator('.summary-card:not([hidden])').waitFor();
      assert.match(await tab.locator('.summary-card .card-title').innerText(), /pallets\/flask/);
      await recovery.close();
      console.log('chromium: PASS (interrupted renderer download, one-click recovery)');
    }
  } finally {
    await browser.close();
  }
}
