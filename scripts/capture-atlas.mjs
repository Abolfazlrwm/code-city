/** Capture real product states. No account, token, browser profile or dev-only scene hooks. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.ATLAS_URL ?? 'http://localhost:4173/');
const mode = process.argv[2] ?? 'plates';
const out = '.artifacts/atlas-film';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: 'en-US',
    ...(mode === 'walk' ? { recordVideo: { dir: out, size: { width: 1280, height: 720 } } } : {}),
  });
  await context.addInitScript(() => {
    localStorage.setItem('codecity:onboarded', '1');
    localStorage.setItem(
      'codecity:prefs',
      JSON.stringify({ locale: 'en', look: { timeOfDay: 'night' } }),
    );
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(60000);
  const load = (hash) => page.goto(new URL(hash, base).href);
  const city = () => page.locator('.summary-card:not([hidden])').waitFor();
  const action = (name) => page.locator(`button[data-action="${name}"]`).click();
  const hold = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
  if (mode === 'plates') {
    await context.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, (route) =>
      route.abort(),
    );
    await load('#/gallery/vitejs/vite');
    await city();
    await hold(1200);
    await shot('vite-city');
    await action('video');
    const film = page.locator('.card-dialog[open] video');
    await film.waitFor({ timeout: 120000 });
    const data = await film.evaluate(async (el) => {
      const blob = await (await fetch(el.src)).blob();
      assertVideo(blob);
      function assertVideo(value) {
        if (!value.type.startsWith('video/')) throw new Error('Expected video');
      }
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    });
    await writeFile(`${out}/orbit-source.webm`, Buffer.from(data, 'base64'));
    await page.keyboard.press('Escape');
    await action('insights');
    await page.locator('.rank-item').first().waitFor();
    await shot('vite-insights');
    await page.keyboard.press('Escape');
    await action('architecture');
    await page.locator('.arch-tab').nth(2).click();
    await hold(700);
    await shot('vite-architecture');
    await page.keyboard.press('Escape');
    await action('time');
    const slider = page.locator('.time-slider');
    await slider.waitFor();
    const box = await slider.boundingBox();
    for (let step = 0; step <= 16; step++) {
      await slider.click({
        position: { x: 8 + ((box.width - 16) * step) / 16, y: box.height / 2 },
      });
      await hold(80);
      await shot(`history-${String(step).padStart(2, '0')}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await load('#/gallery/pallets/flask');
    await page.locator('.sheet-handle').waitFor();
    await page.waitForFunction(() =>
      document.querySelector('.summary-card .card-title')?.textContent.includes('pallets/flask'),
    );
    await hold(1000);
    await shot('flask-phone');
  } else if (mode === 'walk') {
    const movie = page.video();
    await load('#/');
    await page.locator('.landing-city').first().waitFor();
    await hold(2500);
    const input = page.locator('#landing-input');
    await input.pressSequentially('octocat/Spoon-Knife', { delay: 95 });
    await hold(1100);
    await input.press('Enter');
    await city();
    assert.match(await page.locator('.summary-card .card-title').innerText(), /octocat/);
    await hold(4500);
    await page.locator('.topbar a[href="#/gallery"]').click();
    const vite = page.locator('a.gallery-card[href="#/gallery/vitejs/vite"]').first();
    await vite.scrollIntoViewIfNeeded();
    await hold(2400);
    await vite.click();
    await page.waitForFunction(() =>
      document.querySelector('.summary-card .card-title')?.textContent.includes('vitejs/vite'),
    );
    await hold(4200);
    await page.mouse.move(870, 350);
    await page.mouse.down();
    await page.mouse.move(775, 370, { steps: 24 });
    await page.mouse.up();
    await hold(2300);
    await action('insights');
    await hold(3800);
    await page.locator('button.rank-item').first().click();
    await hold(4200);
    await page.keyboard.press('Escape');
    await action('architecture');
    await page.locator('.arch-tab').nth(2).click();
    await hold(4300);
    await page.keyboard.press('Escape');
    await action('time');
    await page.locator('.time-slider').press('Home');
    await hold(3300);
    await page.locator('.time-slider').press('End');
    await hold(2900);
    await page.locator('.time-bar [data-i18n="time.exit"]').click();
    await action('card');
    const save = page.locator('.share-dialog[open] a.primary[download]');
    await save.waitFor();
    await hold(3700);
    const downloading = page.waitForEvent('download');
    await save.click();
    assert.equal(await (await downloading).failure(), null);
    await hold(1600);
    await context.close();
    await movie.saveAs(`${out}/walk-source.webm`);
  } else if (mode === 'compare') {
    await load('#/compare/octocat/Spoon-Knife/octocat/Hello-World');
    await page.locator('.compare-card:not([hidden])').waitFor();
    await hold(1800);
    await shot('twin-city');
  } else throw new Error(`Unknown capture: ${mode}`);
  assert.deepEqual(errors, []);
  console.log(`Captured ${mode}`);
} finally {
  await browser.close();
}
