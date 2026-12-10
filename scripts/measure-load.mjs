/** Measure the landing page's load in headless Chrome against a served production build.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   node scripts/measure-load.mjs http://localhost:4173/code-city/ [runs]
 *
 * Reports the median over runs (cold cache each run): JavaScript loaded before the
 * landing city appears (uncompressed, from Resource Timing), first contentful paint, time
 * until the hero is visible and time until the background city has rendered. Software WebGL (SwiftShader): absolute times
 * are slower than on a real GPU; compare builds on the same machine only.
 */
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4173/code-city/';
const runs = Number(process.argv[3] ?? 5);
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const browser = await chromium.launch({
  channel: process.env.SMOKE_CHANNEL ?? 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const samples = [];
try {
  for (let i = 0; i < runs; i++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const started = Date.now();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('.landing-title').waitFor({ timeout: 60_000 });
    const hero = Date.now() - started;
    await page.locator('.landing-city[aria-pressed="true"]').waitFor({ timeout: 60_000 });
    // The background city: its snapshot has arrived and two frames have been drawn since.
    await page.waitForFunction(
      () =>
        performance
          .getEntriesByType('resource')
          .some((entry) => /\/gallery\/[\w.-]+__[\w.-]+\.json$/.test(entry.name)),
      null,
      { timeout: 60_000 },
    );
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const city = Date.now() - started;
    const { fcp, jsBytes } = await page.evaluate(() => ({
      fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
      // Uncompressed size of every script loaded so far (Resource Timing).
      jsBytes: performance
        .getEntriesByType('resource')
        .filter((entry) => entry.name.endsWith('.js'))
        .reduce((sum, entry) => sum + entry.decodedBodySize, 0),
    }));
    samples.push({ jsKB: Math.round(jsBytes / 1024), fcp: Math.round(fcp ?? -1), hero, city });
    await context.close();
  }
} finally {
  await browser.close();
}
console.info(JSON.stringify({ url, runs, samples }, null, 1));
console.info(
  JSON.stringify({
    medianJsKB: median(samples.map((s) => s.jsKB)),
    medianFcpMs: median(samples.map((s) => s.fcp)),
    medianHeroMs: median(samples.map((s) => s.hero)),
    medianCityMs: median(samples.map((s) => s.city)),
  }),
);
