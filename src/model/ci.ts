/** What the latest CI run says about the default branch. */
export type CiState = 'passing' | 'failing' | 'running' | 'none';

export interface CiStatus {
  readonly state: CiState;
  /** Where the answer came from. */
  readonly source: 'check-runs' | 'status' | 'workflow-runs' | 'none';
  /** Number of checks/workflows considered. */
  readonly checks: number;
  /** Names of failing checks (for the tooltip). */
  readonly failing: readonly string[];
  /** Link to the most relevant run, when known. */
  readonly url: string | null;
}

export const NO_CI: CiStatus = { state: 'none', source: 'none', checks: 0, failing: [], url: null };

export interface CheckRunLike {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly url: string | null;
}

/** Conclusions that mean "the build is broken" (cancelled/skipped/neutral do not). */
const FAILURE = new Set(['failure', 'timed_out', 'startup_failure']);

/**
 * Derive a CI state from check runs (GitHub Actions and other check-run
 * apps). GitHub lists the newest runs first, and a scheduled job on a quiet
 * branch adds a run of the same check every day: only the newest run of each
 * check counts.
 */
export function stateFromCheckRuns(
  allRuns: readonly CheckRunLike[],
  source: CiStatus['source'],
): CiStatus {
  const newest = new Map<string, CheckRunLike>();
  for (const run of allRuns) {
    if (!newest.has(run.name)) {
      newest.set(run.name, run);
    }
  }
  const runs = [...newest.values()];
  if (runs.length === 0) {
    return NO_CI;
  }
  const failing = runs.filter(
    (run) => run.status === 'completed' && FAILURE.has(run.conclusion ?? ''),
  );
  const running = runs.filter((run) => run.status !== 'completed');
  const passing = runs.filter((run) => run.conclusion === 'success');
  let state: CiState = 'none';
  if (failing.length > 0) {
    state = 'failing';
  } else if (running.length > 0) {
    state = 'running';
  } else if (passing.length > 0) {
    state = 'passing';
  }
  const highlight = failing[0] ?? running[0] ?? passing[0] ?? runs[0];
  return {
    state,
    source,
    checks: runs.length,
    failing: failing.map((run) => run.name),
    url: highlight?.url ?? null,
  };
}

/** Derive a CI state from the legacy combined commit status. */
export function stateFromCombinedStatus(
  state: string,
  totalCount: number,
  url: string | null,
): CiStatus {
  if (totalCount === 0) {
    return NO_CI;
  }
  const mapped: CiState =
    state === 'success'
      ? 'passing'
      : state === 'failure' || state === 'error'
        ? 'failing'
        : state === 'pending'
          ? 'running'
          : 'none';
  return { state: mapped, source: 'status', checks: totalCount, failing: [], url };
}

/** Weather shown over the city for a CI state. */
export type Weather = 'sunny' | 'storm' | 'cloudy' | 'clear';

export function weatherFor(state: CiState): Weather {
  switch (state) {
    case 'passing':
      return 'sunny';
    case 'failing':
      return 'storm';
    case 'running':
      return 'cloudy';
    case 'none':
      return 'clear';
  }
}
