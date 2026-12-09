import type { CityAnalysis } from '../analysis/cityAnalysis.ts';
import type { CommitSummary, TreeFile } from '../github/types.ts';

/** What a city looked like at one load. */
export interface CitySide {
  readonly head: CommitSummary;
  /** Newest first (the next load's list decides which commits are new). */
  readonly recentCommits: readonly CommitSummary[];
  readonly files: readonly TreeFile[];
  readonly analysis: CityAnalysis | null;
}

export interface CityDiff {
  /** Commits that arrived since the earlier load, newest first. */
  readonly newCommits: readonly CommitSummary[];
  /** The earlier head is not among the latest commits listed (many commits, or rewritten history). */
  readonly beyondWindow: boolean;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  /** Same path, different content (blob SHA). */
  readonly modified: readonly string[];
  /**
   * Import links that appeared or disappeared, counted only where the
   * importing file was analyzed both times (analysis samples can differ).
   */
  readonly addedLinks: readonly (readonly [string, string])[];
  readonly removedLinks: readonly (readonly [string, string])[];
}

function linkKey(from: string, to: string): string {
  return `${from}\u0000${to}`;
}

/** Compare two loads of the same repository. */
export function diffCities(before: CitySide, after: CitySide): CityDiff {
  const headIndex = after.recentCommits.findIndex((commit) => commit.sha === before.head.sha);
  const moved = after.head.sha !== before.head.sha;
  const newCommits = !moved
    ? []
    : headIndex >= 0
      ? after.recentCommits.slice(0, headIndex)
      : after.recentCommits;

  const old = new Map(before.files.map((file) => [file.path, file]));
  const now = new Map(after.files.map((file) => [file.path, file]));
  const added: string[] = [];
  const modified: string[] = [];
  for (const [path, file] of now) {
    const earlier = old.get(path);
    if (!earlier) added.push(path);
    else if (earlier.sha !== file.sha || earlier.size !== file.size) modified.push(path);
  }
  const removed = [...old.keys()].filter((path) => !now.has(path));

  const addedLinks: [string, string][] = [];
  const removedLinks: [string, string][] = [];
  if (before.analysis && after.analysis) {
    const analyzedBefore = before.analysis.lines;
    const analyzedAfter = after.analysis.lines;
    const oldLinks = new Set(before.analysis.edges.map(([from, to]) => linkKey(from, to)));
    const newLinks = new Set(after.analysis.edges.map(([from, to]) => linkKey(from, to)));
    for (const [from, to] of after.analysis.edges) {
      if (!oldLinks.has(linkKey(from, to)) && analyzedBefore.has(from)) addedLinks.push([from, to]);
    }
    for (const [from, to] of before.analysis.edges) {
      if (!newLinks.has(linkKey(from, to)) && analyzedAfter.has(from))
        removedLinks.push([from, to]);
    }
  }

  const sort = (paths: string[]): string[] => paths.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    newCommits,
    beyondWindow: moved && headIndex < 0,
    added: sort(added),
    removed: sort(removed),
    modified: sort(modified),
    addedLinks,
    removedLinks,
  };
}

/** Nothing changed between the two loads. */
export function unchanged(diff: CityDiff): boolean {
  return (
    diff.newCommits.length === 0 &&
    diff.added.length === 0 &&
    diff.removed.length === 0 &&
    diff.modified.length === 0
  );
}
