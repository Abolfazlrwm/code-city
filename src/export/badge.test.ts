import { describe, expect, it } from 'vitest';
import { badgeMessage, badgeSvg, embedSnippet, iframeSnippet, textWidth } from './badge.ts';

// Local mid-day: the badge shows the local calendar day, whatever zone the tests run in.
const date = new Date(2026, 11, 9, 12, 0, 0).getTime();

describe('badgeSvg', () => {
  const svg = badgeSvg({ repo: 'vitejs/vite', files: 3033, language: 'TypeScript', date });

  it('is a self-contained, accessible SVG with the city facts', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('<title>Code City: vitejs/vite, data of 2026-12-09</title>');
    expect(svg).toContain('vitejs/vite · 3K files · TypeScript · 2026-12-09</text>');
    expect(svg).toContain('>CODE CITY</text>');
    // No external references: it renders the same when committed to any repository.
    expect(svg).not.toMatch(/href=|url\(|<image/);
  });

  it('sizes the badge to its text and fixes the text width', () => {
    const width = Number(/width="(\d+)"/.exec(svg)?.[1]);
    expect(width).toBeGreaterThan(textWidth('vitejs/vite · 3K files · TypeScript · 2026-12-09'));
    expect(svg).toMatch(/textLength="\d+" lengthAdjust="spacingAndGlyphs"/);
  });

  it('escapes names that would break the markup', () => {
    const odd = badgeSvg({ repo: 'a&b/<c>', files: 1, language: null, date });
    expect(odd).toContain('a&amp;b/&lt;c&gt; · 1 file');
    expect(odd).not.toContain('<c>');
  });
});

describe('badgeMessage', () => {
  it('rounds large file counts and dates the data', () => {
    expect(badgeMessage({ repo: 'r/r', files: 7304, language: 'JavaScript', date })).toBe(
      'r/r · 7.3K files · JavaScript · 2026-12-09',
    );
    expect(badgeMessage({ repo: 'g/g', files: 130, language: null, date })).toBe(
      'g/g · 130 files · 2026-12-09',
    );
    expect(badgeMessage({ repo: 'b/b', files: 123_456, language: null, date })).toBe(
      'b/b · 123K files · 2026-12-09',
    );
  });
});

describe('embedSnippet', () => {
  const url = 'https://abolfazlrwm.github.io/code-city/#/gallery/vitejs/vite';

  it('links the committed image to the live city', () => {
    expect(embedSnippet('markdown', 'code-city.svg', url, 'Explore vitejs/vite in Code City')).toBe(
      `[![Explore vitejs/vite in Code City](code-city.svg)](${url})`,
    );
    expect(embedSnippet('html', 'code-city.png', url, 'vitejs/vite as a city', 600)).toBe(
      `<a href="${url}"><img src="code-city.png" alt="vitejs/vite as a city" width="600"></a>`,
    );
  });
});

describe('iframeSnippet', () => {
  it('embeds the city with a title, lazily, and escapes what it quotes', () => {
    const code = iframeSnippet(
      'https://abolfazlrwm.github.io/code-city/#/gallery/redis/redis?embed',
      'redis/redis as a 3D city "Code City"',
    );
    expect(code).toBe(
      '<iframe src="https://abolfazlrwm.github.io/code-city/#/gallery/redis/redis?embed" ' +
        'title="redis/redis as a 3D city &quot;Code City&quot;" width="800" height="450" ' +
        'style="border:0;border-radius:12px;max-width:100%" loading="lazy" allow="fullscreen" ' +
        'allowfullscreen></iframe>',
    );
  });
});
