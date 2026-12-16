import { describe, expect, it } from 'vitest';
import type { DiscoverQuery } from './discover.ts';
import { DEFAULT_QUERY, discover, languageFacets, shelfFacets, trendingSlugs } from './discover.ts';
import type { GalleryEntry } from './gallery.ts';

function entry(fullName: string, extra: Partial<GalleryEntry>): GalleryEntry {
  return {
    slug: fullName.replace('/', '__'),
    fullName,
    description: null,
    stars: 0,
    files: 100,
    lines: 1000,
    roads: 10,
    ci: 'passing',
    languages: [],
    skyline: [],
    headDate: '',
    snapshotDate: '',
    bytes: 0,
    pace: null,
    ...extra,
  };
}

const ts = { name: 'TypeScript', share: 0.8, color: '#3178c6' };
const go = { name: 'Go', share: 0.9, color: '#00add8' };
const py = { name: 'Python', share: 0.9, color: '#3572a5' };

const entries: GalleryEntry[] = [
  entry('vitejs/vite', {
    stars: 84_000,
    files: 3033,
    roads: 2198,
    languages: [ts],
    category: 'tooling',
    featured: true,
    pace: 40,
  }),
  entry('golang/go', {
    stars: 130_000,
    files: 16_774,
    roads: 9000,
    languages: [go],
    category: 'language',
    featured: true,
    pace: 70,
  }),
  entry('gin-gonic/gin', {
    stars: 80_000,
    files: 130,
    roads: 150,
    languages: [go],
    category: 'web',
    pace: 2,
  }),
  entry('pallets/flask', {
    stars: 70_000,
    files: 236,
    roads: 90,
    languages: [py],
    category: 'web',
    pace: 5,
    description: 'The Python micro framework',
  }),
  entry('quiet/thing', { stars: 10, files: 50, roads: 0, languages: [py] }),
];

const query = (patch: Partial<DiscoverQuery>): string[] =>
  discover(entries, { ...DEFAULT_QUERY, ...patch }).map((e) => e.fullName);

describe('discover', () => {
  it('puts the curated picks first, then the most starred', () => {
    expect(query({})).toEqual([
      'golang/go',
      'vitejs/vite',
      'gin-gonic/gin',
      'pallets/flask',
      'quiet/thing',
    ]);
  });

  it('sorts by files, by coupling and by recent pace', () => {
    expect(query({ sort: 'files' })[0]).toBe('golang/go');
    // gin: 150 links over 130 files is the most tightly wired city.
    expect(query({ sort: 'complexity' })[0]).toBe('gin-gonic/gin');
    expect(query({ sort: 'activity' })).toEqual([
      'golang/go',
      'vitejs/vite',
      'pallets/flask',
      'gin-gonic/gin',
      'quiet/thing',
    ]);
  });

  it('matches every word across fields without a fixed order or spacing', () => {
    expect(query({ text: ' Python  FLASK\tWeb  ' })).toEqual(['pallets/flask']);
    expect(query({ text: 'framework pallets' })).toEqual(['pallets/flask']);
    expect(query({ text: 'web flask', language: 'Go' })).toEqual([]);
    expect(query({ text: 'Python gin' })).toEqual([]);
    expect(query({ text: '  \t ' })).toEqual(query({}));
  });

  it('folds Persian keyboard variants and ignores pasted direction marks', () => {
    const fixture = [entry('ui/sample', { description: 'کتابخانه‌های رابط کاربری ۱۲۹' })];
    const find = (text: string) => discover(fixture, { ...DEFAULT_QUERY, text });
    expect(find('\u200fكِتابخانه هاى ١٢٩')).toEqual(fixture);
    expect(find('کاربري ۱۲9')).toEqual(fixture);
    expect(find('کتابخانههای 129')).toEqual(fixture);
    expect(find('１２８')).toEqual([]);
    expect(find('１２９')).toEqual(fixture);
    expect(find('۱۲۹')).toEqual(fixture);
  });

  it('searches translated category labels as well as the original keys', () => {
    const translated = (category: string) => (category === 'web' ? 'چارچوب‌های وب' : 'سایر');
    const find = (text: string) =>
      discover(entries, { ...DEFAULT_QUERY, text }, translated).map((e) => e.fullName);
    expect(find('وب python')).toEqual(['pallets/flask']);
    expect(find('چارچوب gin')).toEqual(['gin-gonic/gin']);
    expect(find('web gin')).toEqual(['gin-gonic/gin']);
    expect(find('سایر quiet')).toEqual([]);
  });

  it('keeps primary-language filters distinct from text matches on secondary languages', () => {
    const fixture = [entry('example/mixed', { languages: [go, ts] })];
    const request = { ...DEFAULT_QUERY, text: 'TypeScript mixed' };
    expect(discover(fixture, request)).toEqual(fixture);
    expect(discover(fixture, { ...request, language: 'TypeScript' })).toEqual([]);
    expect(discover(fixture, { ...request, language: 'Go' })).toEqual(fixture);
  });

  it('filters by text, shelf and primary language together', () => {
    expect(query({ text: 'micro framework' })).toEqual(['pallets/flask']);
    expect(query({ text: 'TYPESCRIPT' })).toEqual(['vitejs/vite']);
    expect(query({ shelf: 'web' })).toEqual(['gin-gonic/gin', 'pallets/flask']);
    expect(query({ shelf: 'web', language: 'Go' })).toEqual(['gin-gonic/gin']);
    expect(query({ shelf: 'featured', sort: 'stars' })).toEqual(['golang/go', 'vitejs/vite']);
    expect(query({ shelf: 'trending' })).toEqual(['golang/go', 'vitejs/vite', 'pallets/flask']);
    expect(query({ text: 'nothing like this' })).toEqual([]);
  });
});

describe('facets', () => {
  it('offers only shelves and languages that have cities', () => {
    expect(shelfFacets(entries)).toEqual([
      'all',
      'featured',
      'trending',
      'web',
      'tooling',
      'language',
    ]);
    expect(languageFacets(entries).map((facet) => [facet.name, facet.count])).toEqual([
      ['Go', 2],
      ['Python', 2],
      ['TypeScript', 1],
    ]);
  });

  it('names the three fastest-moving cities as trending', () => {
    expect([...trendingSlugs(entries)]).toEqual(['golang__go', 'vitejs__vite', 'pallets__flask']);
  });
});
