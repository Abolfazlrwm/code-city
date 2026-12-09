import { describe, expect, it } from 'vitest';
import type { TreeFile } from '../github/types.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import { NO_AGE } from '../model/age.ts';
import { buildCityModel } from '../model/cityModel.ts';
import { computeInsights } from '../model/insights.ts';
import { passportData } from './passport.ts';

const files: TreeFile[] = [
  { path: 'README.md', size: 600, sha: '1' },
  { path: 'src/core.ts', size: 6400, sha: '2' },
  { path: 'src/a.ts', size: 640, sha: '3' },
  { path: 'src/b.ts', size: 640, sha: '4' },
  { path: 'lib/x.py', size: 320, sha: '5' },
];
const model = buildCityModel({ owner: 'octo', name: 'town' }, files);

function insights(withActivity: boolean) {
  return computeInsights({
    model,
    files,
    activity: withActivity
      ? {
          ...NO_ACTIVITY,
          sampledCommits: 12,
          byPath: new Map([
            [
              'src/a.ts',
              {
                lastChange: null,
                lastMessage: null,
                lastAuthor: null,
                changedSince: null,
                commits: 4,
                churn: 9,
                fixes: 0,
              },
            ],
          ]),
        }
      : null,
    age: NO_AGE,
    graph: null,
    ci: { state: 'passing', source: 'check-runs', checks: 1, failing: [], url: null },
    headTime: Date.UTC(2026, 11, 1),
    now: Date.UTC(2026, 11, 9),
    archived: false,
  });
}

describe('passportData', () => {
  it('fills the papers from the city’s real figures', () => {
    const data = passportData({
      repo: 'octo/town',
      owner: 'octo',
      description: null,
      insights: insights(true),
      ci: 'passing',
      surveyed: Date.UTC(2026, 11, 9),
      commit: 'ec57b8ff4b6e9ae7f2de1f71968648c99b252130',
      url: 'https://abolfazlrwm.github.io/code-city/#/octo/town',
    });
    expect(data).toMatchObject({
      files: 5,
      directories: 2,
      classification: 'hamlet',
      language: { name: 'TypeScript' },
      district: { path: 'src', files: 3 },
      tower: { path: 'src/core.ts', estimated: true },
      active: { path: 'src/a.ts', commits: 4 },
      ci: 'passing',
      commit: 'ec57b8f',
      url: 'abolfazlrwm.github.io/code-city/#/octo/town',
    });
    expect(data.health.known).toBeGreaterThan(0);
  });

  it('says what was not sampled instead of guessing', () => {
    const data = passportData({
      repo: 'octo/town',
      owner: 'octo',
      description: null,
      insights: insights(false),
      ci: null,
      surveyed: 0,
      commit: 'abc',
      url: 'x',
    });
    expect(data.active).toBeNull();
    expect(data.ci).toBeNull();
  });
});
