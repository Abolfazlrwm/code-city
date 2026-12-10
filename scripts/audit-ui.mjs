/** Interface audit of a running Code City, screen by screen, in both languages.
 *
 *   npm run audit:ui                                   (localhost:5173, every viewport and language)
 *   npm run audit:ui -- https://abolfazlrwm.github.io/code-city/ mobile fa
 *   npm run audit:ui -- http://localhost:5173/ desktop,tablet en city insights
 *
 * Arguments: base URL, viewports (desktop, laptop, tablet, mobile, comma-separated
 * or "all"), languages (en, fa or "all") and optionally scenario names. Each screen
 * is checked with axe-core (WCAG 2.0–2.2 A/AA rules) and with layout checks that
 * axe cannot do: horizontal overflow, controls pushed off screen, overlapping
 * panels, clipped text and pointer targets under 24 × 24 CSS pixels (WCAG 2.5.8).
 * Console errors count too. Screenshots and a JSON report per run go to
 * .artifacts/audit/<viewport>-<language>/. Exits non-zero when anything is found.
 *
 * Headless Chrome with software WebGL (SMOKE_GPU=1: the GPU); the gallery cities
 * need no GitHub requests.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  laptop: { viewport: { width: 1280, height: 720 } },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};
const LOCALES = { en: 'en-US', fa: 'fa-IR' };

const [base = 'http://localhost:5173/', viewportArg = 'all', localeArg = 'all', ...only] =
  process.argv.slice(2);
const pick = (arg, all) => (arg === 'all' ? Object.keys(all) : arg.split(','));
const viewports = pick(viewportArg, VIEWPORTS);
const locales = pick(localeArg, LOCALES);
for (const name of viewports) if (!(name in VIEWPORTS)) throw new Error(`Unknown viewport ${name}`);
for (const name of locales) if (!(name in LOCALES)) throw new Error(`Unknown language ${name}`);
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** Layout problems axe does not look for, measured in the page. */
function layoutIssues() {
  const issues = [];
  const vw = innerWidth;
  const vh = innerHeight;
  const visible = (el) => {
    if (el.closest('[hidden]')) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
      return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const describe = (el) =>
    `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${
      el.className && typeof el.className === 'string'
        ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}`
        : ''
    } "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
  const scrolls = (el, axis) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const overflow = getComputedStyle(a)[axis];
      if (
        overflow === 'auto' ||
        overflow === 'scroll' ||
        (axis === 'overflowX' && overflow === 'hidden')
      )
        return true;
    }
    return false;
  };
  if (document.documentElement.scrollWidth > vw + 1)
    issues.push({ kind: 'horizontal-overflow', detail: document.documentElement.scrollWidth });
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea, summary')) {
    if (!visible(el) || el.closest('.city-labels')) continue;
    const r = el.getBoundingClientRect();
    if ((r.left < -1 || r.right > vw + 1) && !scrolls(el, 'overflowX'))
      issues.push({ kind: 'control-offscreen-x', detail: describe(el) });
    if (
      (r.top < -1 || r.bottom > vh + 1) &&
      !scrolls(el, 'overflowY') &&
      getComputedStyle(el).position !== 'fixed'
    )
      issues.push({ kind: 'control-offscreen-y', detail: describe(el) });
    // WCAG 2.5.8: 24 × 24 CSS pixels unless inline in text. Timeline ticks are
    // exempt: their keyboard listbox is an equivalent control.
    const small = r.width < 24 || r.height < 24;
    if (small && !el.matches('.timeline-tick') && getComputedStyle(el).display !== 'inline')
      issues.push({
        kind: 'small-target',
        detail: describe(el),
        size: [r.width, r.height].map(Math.round),
      });
  }
  /** The part of an element that scrolling ancestors do not clip away. */
  const shown = (el) => {
    let { left, top, right, bottom } = el.getBoundingClientRect();
    for (let a = el.parentElement; a; a = a.parentElement) {
      const style = getComputedStyle(a);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const p = a.getBoundingClientRect();
      left = Math.max(left, p.left);
      top = Math.max(top, p.top);
      right = Math.min(right, p.right);
      bottom = Math.min(bottom, p.bottom);
    }
    return { left, top, right, bottom };
  };
  const panels = [
    ...document.querySelectorAll(
      '.explorer-panel, .quest-panel, .timeline-panel, .insights-panel, .side-panel .card:not([hidden]), .tour-panel, .time-bar, .photo-bar, .follow-banner, .embed-badge',
    ),
  ].filter(visible);
  for (let i = 0; i < panels.length; i++) {
    for (let j = i + 1; j < panels.length; j++) {
      if (panels[i].contains(panels[j]) || panels[j].contains(panels[i])) continue;
      const a = shown(panels[i]);
      const b = shown(panels[j]);
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 4 && h > 4)
        issues.push({
          kind: 'panel-overlap',
          detail: `${describe(panels[i])} x ${describe(panels[j])}`,
          area: Math.round(w * h),
        });
    }
  }
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length > 0 || !el.textContent.trim() || !visible(el)) continue;
    if (el.closest('.city-labels, svg, option, script, style, .visually-hidden')) continue;
    const style = getComputedStyle(el);
    const clipped = el.scrollWidth > el.clientWidth + 1 && style.overflowX === 'hidden';
    if (clipped && style.textOverflow !== 'ellipsis')
      issues.push({ kind: 'text-clipped', detail: describe(el) });
  }
  return issues;
}

async function axeViolations(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
      resultTypes: ['violations'],
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      count: v.nodes.length,
      nodes: v.nodes.slice(0, 6).map((n) => ({
        target: n.target.join(' '),
        html: n.html.slice(0, 160),
        summary: n.failureSummary?.slice(0, 220),
      })),
    }));
  });
}

/** The screens, visited in order in one tab (each starts from the previous one). */
function scenarios(page) {
  const load = (hash) => page.goto(new URL(hash, base).href);
  const cityFor = async (repo) => {
    await page.waitForFunction(
      (name) =>
        document
          .querySelector('.summary-card:not([hidden]) .card-title')
          ?.textContent.includes(name),
      repo,
      { polling: 100, timeout: 180_000 },
    );
    await page.waitForTimeout(900);
  };
  const key = async (name) => {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await page.keyboard.press(name);
  };
  const escape = async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  };
  const openSheet = async () => {
    const handle = page.locator('.sheet-handle');
    if ((await handle.isVisible()) && (await handle.getAttribute('aria-expanded')) !== 'true')
      await handle.click();
  };
  const tab = (index) => async () => {
    await page.locator('.explorer-panel [role="tab"]').nth(index).click();
    await page.waitForTimeout(1200);
  };
  return [
    [
      'landing',
      async () => {
        await load('#/');
        await page.locator('.landing-title').waitFor();
        await page.locator('.landing-city').first().waitFor();
      },
    ],
    [
      'screening-room',
      async () => {
        await load('#/');
        await page.locator('.film-open').click();
        await page.locator('.film-room[open]').waitFor();
        await page.waitForFunction(
          () => document.querySelector('.film-frame img')?.naturalWidth > 0,
        );
      },
    ],
    [
      'discover',
      async () => {
        await load('#/gallery');
        await page.locator('.gallery-card').first().waitFor();
      },
    ],
    [
      'city',
      async () => {
        await load('#/gallery/pallets/flask');
        await cityFor('pallets/flask');
      },
    ],
    [
      'selection',
      async () => {
        await key('f');
        await page.keyboard.type('app.py');
        await page.waitForTimeout(400);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(1500);
      },
    ],
    [
      'insights',
      async () => {
        await key('Escape');
        await key('i');
        await page.locator('.insights-panel:not([hidden])').waitFor();
      },
    ],
    [
      'architecture',
      async () => {
        await key('Escape');
        await key('a');
        await page.locator('.explorer-panel:not([hidden])').waitFor();
        await page.waitForTimeout(1500);
      },
    ],
    ['architecture-map', tab(1)],
    ['architecture-modules', tab(2)],
    ['architecture-folders', tab(3)],
    [
      'quests',
      async () => {
        await key('Escape');
        await key('q');
        await page.locator('.quest-panel:not([hidden])').waitFor();
      },
    ],
    [
      'timeline',
      async () => {
        await key('Escape');
        await key('c');
        await page.locator('.timeline-panel:not([hidden])').waitFor();
        await page.waitForTimeout(600);
      },
    ],
    [
      'tour',
      async () => {
        await key('Escape');
        await key('j');
        await page.locator('.tour-panel:not([hidden])').waitFor();
        await page.waitForTimeout(1500);
      },
    ],
    [
      'time-travel',
      async () => {
        await key('Escape');
        await key('t');
        await page.locator('.time-bar:not([hidden])').waitFor();
        await page.waitForTimeout(800);
        await page.click('.time-compare-toggle');
        await page.waitForTimeout(800);
      },
    ],
    [
      'photo',
      async () => {
        await page.click('.time-bar [data-i18n="time.exit"]');
        await page.locator('.time-bar').waitFor({ state: 'hidden' });
        await page.waitForTimeout(600);
        await key('p');
        await page.locator('.photo-bar:not([hidden])').waitFor();
      },
    ],
    [
      'together',
      async () => {
        await key('Escape');
        await page.waitForTimeout(400);
        await key('m');
        await page.locator('#session-card:not([hidden])').waitFor();
        await page.waitForTimeout(600);
      },
    ],
    [
      'share',
      async () => {
        await openSheet();
        await page.click('button[data-action="card"]');
        await page.locator('dialog.share-dialog[open]').waitFor();
        await page.waitForTimeout(800);
      },
    ],
    [
      'settings',
      async () => {
        await escape();
        await key('s');
        await page.locator('dialog[open]').first().waitFor();
      },
    ],
    [
      'shortcuts',
      async () => {
        await escape();
        await key('?');
        await page.locator('dialog.shortcuts-dialog[open]').waitFor();
      },
    ],
    [
      'token',
      async () => {
        await escape();
        await page
          .locator('.topbar-actions button')
          .filter({ hasText: /Token|توکن/ })
          .click();
        await page.locator('dialog[open]').first().waitFor();
      },
    ],
    [
      'missing-city',
      async () => {
        await page.keyboard.press('Escape');
        await load('#/gallery/nobody/nothing');
        await page.locator('.status-card[data-tone="error"]').waitFor();
      },
    ],
    [
      'embed',
      async () => {
        await load('#/gallery/expressjs/express?embed');
        await page.locator('.embed-badge:not([hidden])').waitFor({ timeout: 180_000 });
        await page.waitForTimeout(800);
      },
    ],
  ];
}

async function auditRun(browser, viewportName, locale) {
  const out = join('.artifacts', 'audit', `${viewportName}-${locale}`);
  await mkdir(out, { recursive: true });
  const context = await browser.newContext({
    ...VIEWPORTS[viewportName],
    locale: LOCALES[locale],
    reducedMotion: 'reduce',
  });
  await context.addInitScript((lang) => {
    localStorage.setItem('codecity:onboarded', '1');
    localStorage.setItem('codecity:prefs', JSON.stringify({ locale: lang }));
  }, locale);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text()))
      errors.push(`console: ${message.text().slice(0, 300)}`);
  });
  const report = { base, viewport: viewportName, locale, scenarios: {} };
  for (const [name, setup] of scenarios(page)) {
    if (only.length > 0 && !only.includes(name)) continue;
    const before = errors.length;
    const started = Date.now();
    try {
      await setup();
      await page.waitForTimeout(400);
      const issues = await page.evaluate(layoutIssues);
      const violations = await axeViolations(page);
      await page.screenshot({ path: join(out, `${name}.png`) });
      report.scenarios[name] = {
        ms: Date.now() - started,
        issues,
        violations,
        errors: errors.slice(before),
      };
    } catch (error) {
      report.scenarios[name] = {
        failed: String(error).slice(0, 400),
        errors: errors.slice(before),
      };
      await page.screenshot({ path: join(out, `${name}-FAILED.png`) }).catch(() => undefined);
    }
  }
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await context.close();
  return report;
}

const browser = await chromium.launch({
  channel: process.env.SMOKE_CHANNEL ?? 'chrome',
  headless: true,
  // SMOKE_GPU=1 renders on the machine's GPU, as for the smoke test.
  args:
    process.env.SMOKE_GPU === '1'
      ? ['--enable-gpu', '--ignore-gpu-blocklist']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let problems = 0;
try {
  for (const viewportName of viewports) {
    for (const locale of locales) {
      const report = await auditRun(browser, viewportName, locale);
      for (const [name, result] of Object.entries(report.scenarios)) {
        const findings = [
          result.failed ? `FAILED ${result.failed}` : '',
          ...(result.violations ?? []).map((v) => `axe ${v.id} (${v.count})`),
          ...(result.issues ?? []).map((issue) => `${issue.kind} ${issue.detail}`),
          ...result.errors,
        ].filter(Boolean);
        problems += findings.length;
        const label = `${viewportName}/${locale} ${name}`;
        console.log(`${findings.length === 0 ? 'PASS' : 'FAIL'}  ${label}`);
        for (const finding of findings) console.log(`      ${finding}`);
      }
    }
  }
} finally {
  await browser.close();
}
console.log(problems === 0 ? 'No findings.' : `${problems} finding(s); see .artifacts/audit/.`);
process.exitCode = problems === 0 ? 0 : 1;
