/** Share pages for the gallery cities: Open Graph previews that show the actual city.
 *
 *   npm run share:pages                  (every city in public/gallery/index.json)
 *   npm run share:pages -- redis__redis  (only these slugs)
 *
 * Links into the app are hash routes, and every hash route is the same index.html to a
 * crawler, so a shared city link can only show the site's generic preview. For gallery
 * cities this writes public/s/<owner>/<name>/index.html: its own title, description and
 * card image (rendered by the real WebGL view of the stored snapshot, GitHub requests
 * blocked), and a redirect into the app. Run the Vite dev server first; rerun after
 * regenerating snapshots. SITE_URL sets the deployed address used in absolute links.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const root = join(import.meta.dirname, '..');
const gallery = join(root, 'public', 'gallery');
const output = join(root, 'public', 's');
const index = JSON.parse(await readFile(join(gallery, 'index.json'), 'utf8'));
const site = new URL(process.env.SITE_URL ?? 'https://abolfazlrwm.github.io/code-city/');
const base = new URL(process.env.ATLAS_URL ?? 'http://localhost:5173/');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Card rendering needs the local dev server');
}
const only = new Set(process.argv.slice(2));
const width = 1200;
const height = 630;

const escapeHtml = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const count = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** "1,962 files and 694K lines, mostly C (65%)". */
function figures(entry) {
  const main = entry.languages[0];
  const language = main ? `, mostly ${main.name} (${Math.round(main.share * 100)}%)` : '';
  return `${count.format(entry.files)} files and ${compact.format(entry.lines)} lines${language}`;
}

function page(entry, date) {
  const [owner, name] = entry.fullName.split('/');
  const path = `s/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/`;
  const pageUrl = new URL(path, site).href;
  const app = `../../../#/gallery/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const title = `${entry.fullName} as a 3D city · Code City`;
  const description =
    `${figures(entry)}, mapped as districts, towers and dependency roads. ` +
    `Gallery snapshot of ${date}; explore it in your browser.`;
  const image = new URL(`${path}card.jpg`, site).href;
  const alt = `${entry.fullName} rendered as a 3D city of its files`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(pageUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Code City" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(pageUrl)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="${width}" />
    <meta property="og:image:height" content="${height}" />
    <meta property="og:image:alt" content="${escapeHtml(alt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />
    <meta name="twitter:image:alt" content="${escapeHtml(alt)}" />
    <meta http-equiv="refresh" content="0; url=${escapeHtml(app)}" />
    <script>
      location.replace(${JSON.stringify(app)});
    </script>
    <style>
      body {
        margin: 0;
        padding: 48px 24px;
        background: #0b1020;
        color: #e8f4f1;
        font: 16px/1.5 system-ui, sans-serif;
        text-align: center;
      }
      a {
        color: #81dcc6;
      }
    </style>
  </head>
  <body>
    <p><a href="${escapeHtml(app)}">Open ${escapeHtml(entry.fullName)} in Code City</a></p>
  </body>
</html>
`;
}

const browser = await chromium.launch({
  channel: process.env.ATLAS_CHANNEL ?? 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const tab = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await tab.route(/https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, (route) =>
    route.abort(),
  );
  // One look for every card: the cinematic style at sunset.
  await tab.addInitScript(() => {
    localStorage.setItem('codecity:onboarded', '1');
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
    const snapshot = JSON.parse(await readFile(join(gallery, `${entry.slug}.json`), 'utf8'));
    const date = day.format(new Date(snapshot.createdAt));
    const url = new URL(base);
    url.hash = `/gallery/${entry.fullName}`;
    await tab.goto(url.href);
    await tab.waitForFunction(
      (name) => {
        const city = window.codecity?.scene.primary;
        return city && `${city.model.repo.owner}/${city.model.repo.name}` === name;
      },
      entry.fullName,
      { timeout: 180_000 },
    );
    await tab.waitForTimeout(1500);
    const jpeg = await tab.evaluate(
      async ({ width, height, entry, date, figures, address }) => {
        const scene = window.codecity.scene;
        scene.setShowcase(true, 0.2);
        scene.resetCamera();
        await new Promise((resolve) => setTimeout(resolve, 1600));
        const frame = scene.stage.captureFrame(width * 2);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(width / frame.width, height / frame.height);
        ctx.drawImage(
          frame,
          (width - frame.width * scale) / 2,
          (height - frame.height * scale) / 2,
          frame.width * scale,
          frame.height * scale,
        );
        const shade = ctx.createLinearGradient(0, 0, width, 0);
        shade.addColorStop(0, 'rgba(6, 12, 19, 0.97)');
        shade.addColorStop(0.42, 'rgba(6, 12, 19, 0.84)');
        shade.addColorStop(0.66, 'rgba(6, 12, 19, 0)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, width, height);
        const floor = ctx.createLinearGradient(0, height - 170, 0, height);
        floor.addColorStop(0, 'rgba(6, 12, 19, 0)');
        floor.addColorStop(1, 'rgba(6, 12, 19, 0.88)');
        ctx.fillStyle = floor;
        ctx.fillRect(0, height - 170, width, 170);

        const sans = `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
        const mono = `ui-monospace, SFMono-Regular, Consolas, monospace`;
        const left = 72;
        const column = 560;
        /** Set a bold sans font, as large as `size` while the text fits `max`. */
        const fit = (text, size, max) => {
          let px = size;
          ctx.font = `700 ${px}px ${sans}`;
          while (px > 24 && ctx.measureText(text).width > max) {
            px -= 2;
            ctx.font = `700 ${px}px ${sans}`;
          }
        };
        const lines = (text, max, count) => {
          const words = text.split(/\s+/);
          const out = [];
          let line = '';
          for (const word of words) {
            const next = line ? `${line} ${word}` : word;
            if (ctx.measureText(next).width <= max || !line) line = next;
            else {
              out.push(line);
              line = word;
            }
          }
          if (line) out.push(line);
          if (out.length > count) {
            out.length = count;
            let last = out[count - 1];
            while (last && ctx.measureText(`${last}…`).width > max) last = last.slice(0, -1);
            out[count - 1] = `${last.trimEnd()}…`;
          }
          return out;
        };

        ctx.save();
        ctx.translate(left, 70);
        ctx.scale(28 / 24, 28 / 24);
        ctx.strokeStyle = '#81dcc6';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke(new Path2D('M3 18V9l6-3v12m0-5 6-3v8m0-13 6-3v16M2 21h20'));
        ctx.restore();
        ctx.fillStyle = '#81dcc6';
        ctx.font = `700 19px ${mono}`;
        ctx.fillText('CODE CITY', left + 42, 95);

        const [owner, name] = entry.fullName.split('/');
        ctx.fillStyle = '#9fb2ba';
        ctx.font = `500 28px ${sans}`;
        ctx.fillText(`${owner} /`, left, 190);
        ctx.fillStyle = '#f2f6f5';
        fit(name, 64, column);
        ctx.fillText(name, left, 256);

        ctx.fillStyle = '#c2ced3';
        ctx.font = `400 22px ${sans}`;
        let y = 312;
        for (const line of lines(entry.description ?? '', column, 2)) {
          ctx.fillText(line, left, y);
          y += 32;
        }
        ctx.fillStyle = '#e8f4f1';
        ctx.font = `600 20px ${mono}`;
        for (const line of lines(figures, column, 2)) {
          ctx.fillText(line, left, y + 22);
          y += 28;
        }
        ctx.fillStyle = '#81dcc6';
        ctx.font = `600 19px ${sans}`;
        ctx.fillText(`Gallery snapshot of ${date}`, left, y + 64);

        ctx.fillStyle = '#8fa3ad';
        ctx.font = `500 18px ${mono}`;
        ctx.fillText(address, left, height - 48);
        return canvas.toDataURL('image/jpeg', 0.86);
      },
      {
        width,
        height,
        entry: { fullName: entry.fullName, description: entry.description },
        date,
        figures: figures(entry),
        address: `${site.host}${site.pathname.replace(/\/$/, '')}`,
      },
    );
    const [owner, name] = entry.fullName.split('/');
    const directory = join(output, owner, name);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'card.jpg'), Buffer.from(jpeg.split(',')[1], 'base64'));
    await writeFile(join(directory, 'index.html'), page(entry, date));
    console.info(`Share page for ${entry.fullName} (${date})`);
  }
} finally {
  await browser.close();
}
