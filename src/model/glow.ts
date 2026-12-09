import type { FileActivity } from './activity.ts';

const DAY = 24 * 3600_000;

/** Windows lit in a building nobody touched recently ("forgotten" files stay dark). */
export const DORMANT_GLOW = 0.05;

/**
 * Fraction of a building's windows that are lit (0–1) from recent activity:
 * exact recent changes glow brightly and fade over about a month, frequent
 * changes add more light, and files only known to have changed somewhere in
 * the sampled window get a dimmer glow.
 */
export function glowLevel(activity: FileActivity | undefined, now: number): number {
  if (!activity) {
    return DORMANT_GLOW;
  }
  const lastChange = activity.lastChange;
  if (lastChange !== null) {
    const days = Math.max(0, (now - lastChange) / DAY);
    const recency = Math.exp(-days / 30);
    const busy = Math.min(1, activity.commits / 4) * 0.25;
    return Math.min(0.95, 0.3 + 0.5 * recency + busy);
  }
  const changedSince = activity.changedSince;
  if (changedSince !== null) {
    const days = Math.max(0, (now - changedSince) / DAY);
    return 0.18 + 0.22 * Math.exp(-days / 90);
  }
  return DORMANT_GLOW;
}
