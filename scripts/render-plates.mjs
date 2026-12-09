/** Regenerate the gallery's contact sheet from the actual WebGL views.
 * Run the Vite dev server first. Uses a clean, headless Chrome profile, never a token.
 * ATLAS_CHANNEL=msedge selects an installed Edge; ATLAS_URL can point to another local dev port.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const root = join(import.meta.dirname, '..');
const directory = join(root, 'public', 'gallery');
const indexPath = join(directory, 'index.json');
const index = JSON.parse(await readFile(indexPath, 'utf8'));
const base = new URL(process.env.ATLAS_URL ?? 'http://localhost:5173/');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Atlas capture needs the local dev server');
}
const columns = 2;
const rows = 3;
const width = 960;
const height = 540;
const captures = [];
const metadata = [];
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
  for (const [tile, entry] of index.repos.slice(0, columns * rows).entries()) {
    const { head } = JSON.parse(await readFile(join(directory, `${entry.slug}.json`), 'utf8'));
    const url = new URL(base);
    url.hash = `/gallery/${entry.fullName}`;
    const response = page.waitForResponse((r) =>
      new URL(r.url()).pathname.endsWith(`/gallery/${entry.slug}.json`),
    );
    await page.goto(url.href);
    if ((await (await response).json()).head.sha !== head.sha)
      throw new Error('Dev server snapshot differs from disk');
    await page.waitForFunction((name) => {
      const city = window.codecity?.scene.primary;
      return (
        city &&
        `${city.model.repo.owner}/${city.model.repo.name}` === name &&
        document.querySelector('.summary-card:not([hidden]) .card-title a')?.textContent === name
      );
    }, entry.fullName);

    const png = await page.evaluate(() => {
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
      return renderer.domElement.toDataURL('image/png');
    });
    captures.push(png);
    metadata.push({ slug: entry.slug, tile, head: head.sha });
    console.info(`Captured ${entry.fullName} @ ${head.sha.slice(0, 7)}`);
  }
  if (captures.length === 0) throw new Error('No gallery entries to capture');

  const webp = await page.evaluate(
    async ({ captures, columns, rows, width, height }) => {
      const sheet = document.createElement('canvas');
      sheet.width = columns * width;
      sheet.height = rows * height;
      const ctx = sheet.getContext('2d');
      ctx.fillStyle = '#101722';
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      for (const [i, src] of captures.entries()) {
        const img = new Image();
        img.src = src;
        await img.decode();
        ctx.drawImage(img, (i % columns) * width, Math.floor(i / columns) * height, width, height);
      }
      return sheet.toDataURL('image/webp', 0.8);
    },
    { captures, columns, rows, width, height },
  );
  if (!webp.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding failed');
  await writeFile(join(root, 'src', 'ui', 'atlas.webp'), Buffer.from(webp.split(',')[1], 'base64'));
  for (const entry of index.repos) {
    const capture = metadata.find((row) => row.slug === entry.slug);
    if (capture) entry.plate = { tile: capture.tile, head: capture.head };
    else delete entry.plate;
  }
  await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`);
} finally {
  await browser.close();
}
