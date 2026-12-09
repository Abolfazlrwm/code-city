import { describe, expect, it } from 'vitest';
import { badgeMessage, badgeSvg, embedSnippet, textWidth } from './badge.ts';

describe('badgeSvg', () => {
  const svg = badgeSvg({ repo: 'vitejs/vite', files: 3033, language: 'TypeScript' });

  it('is a self-contained, accessible SVG with the city facts', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('<title>Code City: vitejs/vite · 3K files · TypeScript</title>');
    expect(svg).toContain('>CODE CITY</text>');
    // No external references: it renders the same when committed to any repository.
    expect(svg).not.toMatch(/href=|url\(|<image/);
  });

  it('sizes the badge to its text and fixes the text width', () => {
    const width = Number(/width="(\d+)"/.exec(svg)?.[1]);
    expect(width).toBeGreaterThan(textWidth('vitejs/vite · 3K files · TypeScript'));
    expect(svg).toMatch(/textLength="\d+" lengthAdjust="spacingAndGlyphs"/);
  });

  it('escapes names that would break the markup', () => {
    const odd = badgeSvg({ repo: 'a&b/<c>', files: 1, language: null });
    expect(odd).toContain('a&amp;b/&lt;c&gt; · 1 file');
    expect(odd).not.toContain('<c>');
  });
});

describe('badgeMessage', () => {
  it('rounds large file counts', () => {
    expect(badgeMessage({ repo: 'r/r', files: 7304, language: 'JavaScript' })).toBe(
      'r/r · 7.3K files · JavaScript',
    );
    expect(badgeMessage({ repo: 'g/g', files: 130, language: null })).toBe('g/g · 130 files');
    expect(badgeMessage({ repo: 'b/b', files: 123_456, language: null })).toBe('b/b · 123K files');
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
