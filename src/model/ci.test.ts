import { describe, expect, it } from 'vitest';
import type { CheckRunLike } from './ci.ts';
import { NO_CI, stateFromCheckRuns, stateFromCombinedStatus, weatherFor } from './ci.ts';

const run = (
  name: string,
  status: string,
  conclusion: string | null,
  url: string | null = `https://ci/${name}`,
): CheckRunLike => ({ name, status, conclusion, url });

describe('stateFromCheckRuns', () => {
  it('is passing when every completed run succeeded or was neutral', () => {
    const status = stateFromCheckRuns(
      [run('test', 'completed', 'success'), run('lint', 'completed', 'neutral')],
      'check-runs',
    );
    expect(status).toMatchObject({ state: 'passing', checks: 2, failing: [] });
  });

  it('is failing when any run failed or timed out, and names them', () => {
    const status = stateFromCheckRuns(
      [
        run('test', 'completed', 'failure'),
        run('build', 'completed', 'timed_out'),
        run('docs', 'in_progress', null),
        run('lint', 'completed', 'success'),
      ],
      'check-runs',
    );
    expect(status.state).toBe('failing');
    expect(status.failing).toEqual(['test', 'build']);
    expect(status.url).toBe('https://ci/test');
  });

  it('is running while checks are queued or in progress and none failed', () => {
    expect(
      stateFromCheckRuns(
        [run('test', 'queued', null), run('lint', 'completed', 'success')],
        'check-runs',
      ).state,
    ).toBe('running');
  });

  it('counts only the newest run of each check (scheduled jobs repeat daily)', () => {
    const status = stateFromCheckRuns(
      [
        run('lock', 'completed', 'failure', 'https://ci/lock/3'),
        run('lock', 'completed', 'failure', 'https://ci/lock/2'),
        run('nightly', 'completed', 'success'),
        run('nightly', 'completed', 'failure'),
      ],
      'check-runs',
    );
    expect(status).toMatchObject({ state: 'failing', checks: 2, failing: ['lock'] });
    expect(status.url).toBe('https://ci/lock/3');
    expect(
      stateFromCheckRuns(
        [run('test', 'completed', 'success'), run('test', 'completed', 'failure')],
        'check-runs',
      ).state,
    ).toBe('passing');
  });

  it('ignores cancelled and skipped runs', () => {
    expect(
      stateFromCheckRuns(
        [run('deploy', 'completed', 'cancelled'), run('e2e', 'completed', 'skipped')],
        'check-runs',
      ).state,
    ).toBe('none');
    expect(stateFromCheckRuns([], 'check-runs')).toBe(NO_CI);
  });
});

describe('stateFromCombinedStatus', () => {
  it('maps legacy commit statuses', () => {
    expect(stateFromCombinedStatus('success', 2, null).state).toBe('passing');
    expect(stateFromCombinedStatus('failure', 1, null).state).toBe('failing');
    expect(stateFromCombinedStatus('error', 1, null).state).toBe('failing');
    expect(stateFromCombinedStatus('pending', 1, null).state).toBe('running');
    expect(stateFromCombinedStatus('pending', 0, null)).toBe(NO_CI);
  });
});

describe('weatherFor', () => {
  it('turns CI into weather', () => {
    expect(weatherFor('passing')).toBe('sunny');
    expect(weatherFor('failing')).toBe('storm');
    expect(weatherFor('running')).toBe('cloudy');
    expect(weatherFor('none')).toBe('clear');
  });
});
