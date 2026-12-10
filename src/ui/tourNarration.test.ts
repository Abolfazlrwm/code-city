import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadLocale, setLocale } from '../i18n/i18n.ts';
import type { TourStop } from '../model/tour.ts';
import { dwellFor, narrate } from './tourNarration.ts';

beforeAll(async () => {
  await loadLocale('fa');
});

const stops: TourStop[] = [
  {
    target: 'city',
    path: '',
    facts: [
      {
        kind: 'overview',
        files: 3033,
        directories: 971,
        lines: 179_812,
        estimated: true,
        language: 'TypeScript',
        share: 0.58,
        ci: 'failing',
      },
    ],
  },
  { target: 'district', path: 'playground/css', facts: [{ kind: 'district', files: 52 }] },
  {
    target: 'building',
    path: 'packages/vite/src/node/utils.ts',
    facts: [
      { kind: 'tower', lines: 1840, estimated: false },
      { kind: 'hub', importers: 98 },
    ],
  },
  {
    target: 'building',
    path: 'src/a.ts',
    facts: [
      { kind: 'active', commits: 12, sampled: 50 },
      { kind: 'fire', fixes: 3 },
    ],
  },
  {
    target: 'district',
    path: 'packages/vite',
    facts: [{ kind: 'neighborhood', commits: 20, files: 6 }],
  },
  { target: 'building', path: 'old.c', facts: [{ kind: 'dormant', lines: 230, estimated: true }] },
  { target: 'city', path: '', facts: [{ kind: 'finale', good: 5, known: 6 }] },
];

afterEach(() => {
  setLocale('en');
});

describe('narrate', () => {
  it('tells each stop with its real numbers and a reason', () => {
    setLocale('en');
    const [overview, district, tower] = stops.map(narrate);
    expect(overview).toMatchObject({ title: 'City overview', place: null, label: 'Overview' });
    expect(overview?.story).toBe(
      '3,033 files in 971 folders, with roughly 179,812 lines of text. TypeScript accounts for 58% of those lines. The latest CI run failed.',
    );
    expect(district?.place).toBe('playground/css/');
    expect(tower?.story).toBe(
      'At 1,840 lines, this is the longest file in the city, leaving out lockfiles, minified bundles and binaries. 98 files in this repository import it, more than any other file.',
    );
    expect(tower?.why).toMatch(/longer to read/);
  });

  it('leaves no placeholder unfilled, in either language', () => {
    for (const locale of ['en', 'fa'] as const) {
      setLocale(locale);
      for (const stop of stops) {
        const narration = narrate(stop);
        for (const text of [narration.title, narration.story, narration.why, narration.label]) {
          expect(text).not.toMatch(/[{}]/);
          expect(text.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('gives longer stops more reading time, within bounds', () => {
    const short = dwellFor({ title: '', place: null, story: 'x', why: 'y', label: '' });
    const long = dwellFor({ title: '', place: null, story: 'x'.repeat(400), why: '', label: '' });
    expect(short).toBe(7000);
    expect(long).toBe(15_000);
    const tower = stops[2];
    if (!tower) throw new Error('fixture: tower stop missing');
    expect(dwellFor(narrate(tower))).toBeGreaterThan(7000);
  });
});
