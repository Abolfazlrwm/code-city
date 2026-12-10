/** Render the social preview (public/social-preview.png, 1200×630) from a real city.
 *
 *   npm run social:preview
 *
 * Run the Vite dev server first. A gallery snapshot is drawn by the actual WebGL
 * renderer (GitHub requests are blocked), then the title is set beside it.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const root = join(import.meta.dirname, '..');
const base = new URL(process.env.ATLAS_URL ?? 'http://localhost:5173/');
const repo = process.env.SOCIAL_REPO ?? 'vitejs/vite';
const width = 1200;
const height = 630;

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
  await page.addInitScript(() => {
    localStorage.setItem('codecity:onboarded', '1');
    localStorage.setItem(
      'codecity:prefs',
      JSON.stringify({
        locale: 'en',
        look: { preset: 'cinematic', timeOfDay: 'night', quality: 'high', motion: 'reduced' },
      }),
    );
  });
  const url = new URL(base);
  url.hash = `/gallery/${repo}`;
  await page.goto(url.href);
  await page.waitForFunction(
    (name) => {
      const city = window.codecity?.scene.primary;
      return city && `${city.model.repo.owner}/${city.model.repo.name}` === name;
    },
    repo,
    { timeout: 180_000 },
  );
  await page.waitForTimeout(1500);
  const png = await page.evaluate(
    async ({ width, height, repo }) => {
      const scene = window.codecity.scene;
      scene.setShowcase(true, 0.22);
      scene.resetCamera();
      await new Promise((resolve) => setTimeout(resolve, 1600));
      const frame = scene.stage.captureFrame(width * 2);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const scale = Math.max(width / frame.width, height / frame.height);
      const w = frame.width * scale;
      const h = frame.height * scale;
      ctx.fillStyle = '#08131c';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(frame, (width - w) / 2 + 174, (height - h) / 2, w, h);
      const shade = ctx.createLinearGradient(0, 0, width, 0);
      shade.addColorStop(0, 'rgba(6, 12, 19, 0.96)');
      shade.addColorStop(0.38, 'rgba(6, 12, 19, 0.82)');
      shade.addColorStop(0.62, 'rgba(6, 12, 19, 0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, width, height);
      const floor = ctx.createLinearGradient(0, height - 160, 0, height);
      floor.addColorStop(0, 'rgba(6, 12, 19, 0)');
      floor.addColorStop(1, 'rgba(6, 12, 19, 0.85)');
      ctx.fillStyle = floor;
      ctx.fillRect(0, height - 160, width, 160);

      const sans = `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
      const mono = `ui-monospace, SFMono-Regular, Consolas, monospace`;
      const left = 72;
      ctx.save();
      ctx.translate(left, 92);
      ctx.scale(30 / 24, 30 / 24);
      ctx.strokeStyle = '#81dcc6';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(new Path2D('M3 18V9l6-3v12m0-5 6-3v8m0-13 6-3v16M2 21h20'));
      ctx.restore();
      ctx.fillStyle = '#81dcc6';
      ctx.font = `700 20px ${mono}`;
      ctx.fillText('CODE CITY', left + 44, 118);
      ctx.fillStyle = '#f2f6f5';
      ctx.font = `700 64px ${sans}`;
      ctx.fillText('Your repository.', left, 232);
      ctx.fillStyle = '#81dcc6';
      ctx.fillText('A living city.', left, 304);
      ctx.fillStyle = '#c2ced3';
      ctx.font = `400 23px ${sans}`;
      ctx.fillText('Explore any public GitHub repository', left, 368);
      ctx.fillText('as an interactive 3D city.', left, 400);
      ctx.fillStyle = '#8fa3ad';
      ctx.font = `500 18px ${mono}`;
      ctx.fillText(repo + '  /  SNAPSHOT SURVEY', left, height - 70);
      ctx.font = `400 16px ${sans}`;
      ctx.fillText('by Abolfazl Ranjbaran', left, height - 44);
      return canvas.toDataURL('image/png');
    },
    { width, height, repo },
  );
  await writeFile(
    join(root, 'public', 'social-preview.png'),
    Buffer.from(png.split(',')[1], 'base64'),
  );
  console.info(`Social preview rendered from ${repo}`);
} finally {
  await browser.close();
}
