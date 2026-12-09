import { describe, expect, it } from 'vitest';
import { buildCityModel } from '../model/cityModel.ts';
import { languageByName } from '../model/languages.ts';
import {
  commitPace,
  coupling,
  gallerySlug,
  isGallerySlug,
  readGalleryIndex,
  skyline,
  topLanguages,
} from './gallery.ts';

describe('gallerySlug', () => {
  it('makes file-name-safe slugs that isGallerySlug accepts', () => {
    expect(gallerySlug('mrdoob', 'three.js')).toBe('mrdoob__three.js');
    expect(gallerySlug('Some User', 'Repo!')).toBe('some-user__repo-');
    expect(isGallerySlug(gallerySlug('pallets', 'flask'))).toBe(true);
  });

  it('rejects slugs that could escape the gallery folder', () => {
    expect(isGallerySlug('../index')).toBe(false);
    expect(isGallerySlug('a/b__c')).toBe(false);
    expect(isGallerySlug('..__x')).toBe(false);
    expect(isGallerySlug('index')).toBe(false);
  });
});

describe('topLanguages', () => {
  it('keeps the biggest languages with their share and color', () => {
    const top = topLanguages({ Python: 700, Shell: 100, HTML: 200, Brainfuck2: 0 }, 2);
    expect(top.map((language) => [language.name, language.share])).toEqual([
      ['Python', 0.7],
      ['HTML', 0.2],
    ]);
    expect(top[0]?.color).toBe(languageByName('Python')?.color);
  });

  it('copes with empty or unknown languages', () => {
    expect(topLanguages({})).toEqual([]);
    expect(topLanguages({ Nonexistent: 5 })[0]?.color).toBe('#8b949e');
  });
});

describe('skyline', () => {
  const model = buildCityModel(
    { owner: 'o', name: 'r' },
    [
      { path: 'a/small.ts', size: 320, sha: '1' },
      { path: 'a/tall.ts', size: 32_000, sha: '2' },
      { path: 'b/mid.py', size: 8_000, sha: '3' },
      { path: 'b/logo.png', size: 900_000, sha: '4' },
      { path: 'package-lock.json', size: 500_000, sha: '5' },
      { path: 'gone/old.ts', size: 99_000, sha: '' },
    ],
    { maxBuildings: 100 },
  );

  it('keeps the tallest tower of each run, ignoring binaries, lockfiles and ruins', () => {
    const bars = skyline(model, 2);
    expect(bars).toHaveLength(2);
    expect(bars[0]).toEqual([1, languageByName('TypeScript')?.color]);
    expect(bars[1]?.[0]).toBeCloseTo(0.5, 1);
    expect(bars[1]?.[1]).toBe(languageByName('Python')?.color);
  });

  it('never draws more bars than towers', () => {
    expect(skyline(model, 50)).toHaveLength(3);
  });
});

describe('readGalleryIndex', () => {
  const entry = {
    slug: 'pallets__flask',
    fullName: 'pallets/flask',
    description: 'A micro framework',
    stars: 70_000,
    files: 300,
    lines: 50_000,
    roads: 120,
    ci: 'passing',
    languages: [{ name: 'Python', share: 0.99, color: '#3572A5' }],
    skyline: [
      [1, '#3572A5'],
      ['bad', 1],
    ],
    headDate: '2026-12-01T00:00:00Z',
    snapshotDate: '2026-12-09T00:00:00Z',
    bytes: 1234,
  };

  it('reads valid entries and drops malformed ones', () => {
    const index = readGalleryIndex({
      generatedAt: '2026-12-09T00:00:00Z',
      repos: [entry, { slug: '../../etc', fullName: 'x/y' }, 'nonsense'],
    });
    expect(index.repos).toHaveLength(1);
    expect(index.repos[0]?.skyline).toEqual([[1, '#3572A5']]);
    expect(index.repos[0]?.ci).toBe('passing');
  });

  it('keeps only well-formed references to rendered plates', () => {
    const plate = { head: 'a'.repeat(40) };
    const entryWith = (candidate: unknown) =>
      readGalleryIndex({ repos: [{ ...entry, plate: candidate }] }).repos[0];
    expect(entryWith(plate)?.plate).toEqual(plate);
    // An old atlas reference still names its commit.
    expect(entryWith({ ...plate, tile: 3 })?.plate).toEqual(plate);
    expect(entryWith({ head: 'not-a-sha' })?.plate).toBeUndefined();
  });

  it('reads the curated shelf, the pick and the recent pace', () => {
    const [shelved] = readGalleryIndex({
      repos: [{ ...entry, category: 'data', featured: true, pace: 12.5 }],
    }).repos;
    expect(shelved).toMatchObject({ category: 'data', featured: true, pace: 12.5 });
    const [plain] = readGalleryIndex({
      repos: [{ ...entry, category: 'gossip', featured: 'yes', pace: 'fast' }],
    }).repos;
    expect(plain?.category).toBeUndefined();
    expect(plain?.featured).toBeUndefined();
    expect(plain?.pace).toBeNull();
  });

  it('falls back for unknown CI states and rejects non-indexes', () => {
    const index = readGalleryIndex({ repos: [{ ...entry, ci: 'sideways' }] });
    expect(index.repos[0]?.ci).toBe('none');
    expect(() => readGalleryIndex([])).toThrow(/Invalid gallery index/);
  });
});

describe('gallery measures', () => {
  it('turns a sampled window into commits per week', () => {
    const head = Date.UTC(2026, 11, 9);
    expect(commitPace(100, head - 14 * 86_400_000, head)).toBe(50);
    expect(commitPace(30, head - 365 * 86_400_000, head)).toBe(0.6);
    // A burst within one day counts as one day, not as infinity.
    expect(commitPace(20, head - 3_600_000, head)).toBe(140);
    expect(commitPace(10, null, head)).toBeNull();
    expect(commitPace(0, head - 86_400_000, head)).toBeNull();
  });

  it('measures coupling as import links per file', () => {
    expect(coupling({ roads: 2198, files: 3033 })).toBeCloseTo(0.725, 3);
    expect(coupling({ roads: 0, files: 0 })).toBe(0);
  });
});
