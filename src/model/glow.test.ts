import { describe, expect, it } from 'vitest';
import type { FileActivity } from './activity.ts';
import { DORMANT_GLOW, fireLevel, glowLevel } from './glow.ts';

const NOW = Date.UTC(2026, 11, 1);
const DAY = 24 * 3600_000;

function activity(partial: Partial<FileActivity>): FileActivity {
  return {
    lastChange: null,
    lastMessage: null,
    lastAuthor: null,
    changedSince: null,
    commits: 0,
    churn: 0,
    fixes: 0,
    ...partial,
  };
}

describe('fireLevel', () => {
  it('starts burning at two bug-fix commits and grows to a blaze', () => {
    expect(fireLevel(0)).toBe(0);
    expect(fireLevel(1)).toBe(0);
    expect(fireLevel(2)).toBeCloseTo(0.35);
    expect(fireLevel(4)).toBeGreaterThan(fireLevel(3));
    expect(fireLevel(20)).toBe(1);
  });
});

describe('glowLevel', () => {
  it('keeps unknown or untouched files dark', () => {
    expect(glowLevel(undefined, NOW)).toBe(DORMANT_GLOW);
    expect(glowLevel(activity({}), NOW)).toBe(DORMANT_GLOW);
  });

  it('lights recently changed files and fades with age', () => {
    const today = glowLevel(activity({ lastChange: NOW, commits: 1 }), NOW);
    const lastMonth = glowLevel(activity({ lastChange: NOW - 30 * DAY, commits: 1 }), NOW);
    const lastYear = glowLevel(activity({ lastChange: NOW - 365 * DAY, commits: 1 }), NOW);
    expect(today).toBeGreaterThan(lastMonth);
    expect(lastMonth).toBeGreaterThan(lastYear);
    expect(lastYear).toBeGreaterThan(DORMANT_GLOW);
  });

  it('adds light for busy files but never exceeds 0.95', () => {
    const quiet = glowLevel(activity({ lastChange: NOW, commits: 1 }), NOW);
    const busy = glowLevel(activity({ lastChange: NOW, commits: 10 }), NOW);
    expect(busy).toBeGreaterThan(quiet);
    expect(busy).toBeLessThanOrEqual(0.95);
  });

  it('gives a dimmer glow when only the window comparison saw a change', () => {
    const windowOnly = glowLevel(activity({ changedSince: NOW - 10 * DAY }), NOW);
    const exact = glowLevel(activity({ lastChange: NOW - 10 * DAY, commits: 1 }), NOW);
    expect(windowOnly).toBeGreaterThan(DORMANT_GLOW);
    expect(windowOnly).toBeLessThan(exact);
  });
});
