/** Render the gallery's plates: one picture per city, from the actual WebGL view.
 *
 *   npm run atlas:plates                 (every city in public/gallery/index.json)
 *   npm run atlas:plates -- golang__go   (only these slugs)
 *
 * Run the Vite dev server first. Uses a clean, headless Chrome profile and never a token;
 * requests to GitHub are blocked, so every plate shows exactly the stored snapshot.
 * ATLAS_CHANNEL=msedge selects an installed Edge; ATLAS_URL can point to another local dev port.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const root = join(import.meta.dirname, '..');
const directory = join(root, 'public', 'gallery');
const plates = join(directory, 'plates');
const indexPath = join(directory, 'index.json');
const index = JSON.parse(await readFile(indexPath, 'utf8'));
const base = new URL(process.env.ATLAS_URL ?? 'http://localhost:5173/');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Plate capture needs the local dev server');
}
const only = new Set(process.argv.slice(2));
const width = 960;
const height = 540;
await mkdir(plates, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.ATLAS_CHANNEL ?? 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await page.route(/https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, (route) =>
    route.abort(),
  );
  // A fixed look, whatever the visitor's settings would be: the cinematic style at sunset.
  await page.addInitScript(() => {
    localStorage.setItem(
      'codecity:prefs',
      JSON.stringify({
        locale: 'en',
        look: { preset: 'cinematic', timeOfDay: 'sunset', quality: 'high', motion: 'reduced' },
      }),
    );
  });
  for (const entry of index.repos) {
    if (only.size > 0 && !only.has(entry.slug)) continue;
    const { head } = JSON.parse(await readFile(join(directory, `${entry.slug}.json`), 'utf8'));
    const url = new URL(base);
    url.hash = `/gallery/${entry.fullName}`;
    const response = page.waitForResponse((r) =>
      new URL(r.url()).pathname.endsWith(`/gallery/${entry.slug}.json`),
    );
    await page.goto(url.href);
    if ((await (await response).json()).head.sha !== head.sha)
      throw new Error('Dev server snapshot differs from disk');
    await page.waitForFunction(
      (name) => {
        const city = window.codecity?.scene.primary;
        return (
          city &&
          `${city.model.repo.owner}/${city.model.repo.name}` === name &&
          document.querySelector('.summary-card:not([hidden]) .card-title a')?.textContent === name
        );
      },
      entry.fullName,
      { timeout: 180_000 },
    );

    const webp = await page.evaluate(() => {
      const scene = window.codecity.scene;
      const city = scene.primary;
      const { camera, controls, renderer } = scene.stage;
      scene.setRoadsVisible(false); // an architectural plate, not a dependency diagram
      const bounds = city.model.buildings.map((b) => city.view.buildingBox(b.id)).filter(Boolean);
      const roof = bounds.reduce((max, b) => Math.max(max, b.maxY), 0);
      const target = controls.target.set(0, roof * 0.23, 0);
      const eye = target.clone().set(1.05, 0.73, 1.24).normalize();
      const right = target.clone().set(eye.z, 0, -eye.x).normalize();
      const up = target.clone().crossVectors(eye, right);
      const point = target.clone();
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      let distance = 10;
      const half = city.layout.size / 2;
      bounds.push({ minX: -half, maxX: half, minZ: -half, maxZ: half, minY: 0, maxY: 0 });
      for (const box of bounds) {
        for (const x of [box.minX, box.maxX]) {
          for (const y of [box.minY, box.maxY]) {
            for (const z of [box.minZ, box.maxZ]) {
              point.set(x, y, z).sub(target);
              const room = Math.max(
                Math.abs(point.dot(up)),
                Math.abs(point.dot(right)) / camera.aspect,
              );
              distance = Math.max(distance, point.dot(eye) + room / (0.84 * tan));
            }
          }
        }
      }
      camera.position.copy(target).addScaledVector(eye, distance);
      controls.update();
      scene.stage.renderNow();
      return renderer.domElement.toDataURL('image/webp', 0.82);
    });
    if (!webp.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding failed');
    await writeFile(join(plates, `${entry.slug}.webp`), Buffer.from(webp.split(',')[1], 'base64'));
    entry.plate = { head: head.sha };
    console.info(`Plate for ${entry.fullName} @ ${head.sha.slice(0, 7)}`);
  }
  await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`);
} finally {
  await browser.close();
}
