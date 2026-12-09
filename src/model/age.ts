import type { CommitSummary, TreeFile } from '../github/types.ts';

/** How far back the age probe looks. */
export const PROBE_MONTHS = 12;

/** The repository's files at the probe moment (about a year ago). */
export interface AgeProbe {
  readonly date: number;
  readonly commit: CommitSummary;
  readonly files: readonly TreeFile[];
}

export interface AgeInfo {
  /** Files whose content is identical to a year ago: untouched for at least that long. */
  readonly abandoned: ReadonlySet<string>;
  /** Files that existed at the probe but not any more: deleted within the year. */
  readonly deleted: ReadonlySet<string>;
  /** When the probe was taken (null without a probe). */
  readonly probeDate: number | null;
}

export const NO_AGE: AgeInfo = { abandoned: new Set(), deleted: new Set(), probeDate: null };

/**
 * First day (UTC) of the month `months` before `time`. Quantizing to a month
 * keeps the probe's point-in-time lookup cacheable for weeks instead of
 * changing with every new commit.
 */
export function probeTime(time: number, months = PROBE_MONTHS): number {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, 1);
}

/**
 * Files that existed at the probe but not any more, with their last known
 * size. They get no blob SHA (they are not at the head) and become ruins.
 */
export function deletedSinceProbe(
  headFiles: readonly TreeFile[],
  probe: AgeProbe | null,
): TreeFile[] {
  const headPaths = new Set(headFiles.map((file) => file.path));
  return (probe?.files ?? [])
    .filter((file) => !headPaths.has(file.path))
    .map((file) => ({ ...file, sha: '' }));
}

/** Compare today's files with the probe by blob SHA. */
export function compareWithProbe(headFiles: readonly TreeFile[], probe: AgeProbe | null): AgeInfo {
  if (!probe) {
    return NO_AGE;
  }
  const then = new Map(probe.files.map((file) => [file.path, file.sha]));
  const now = new Set<string>();
  const abandoned = new Set<string>();
  for (const file of headFiles) {
    now.add(file.path);
    if (file.sha !== '' && then.get(file.path) === file.sha) {
      abandoned.add(file.path);
    }
  }
  const deleted = new Set<string>();
  for (const path of then.keys()) {
    if (!now.has(path)) {
      deleted.add(path);
    }
  }
  return { abandoned, deleted, probeDate: probe.date };
}
