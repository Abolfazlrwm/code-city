import type { DistrictLayout } from '../layout/cityLayout.ts';
import type { FileActivity } from '../model/activity.ts';
import type { Building } from '../model/cityModel.ts';
import { formatDate, formatNumber, formatRelativeTime, t, tn } from '../i18n/i18n.ts';
import { formatBytes } from '../util/format.ts';
import { getLocale } from '../i18n/i18n.ts';

export interface InfoRow {
  readonly label: string;
  readonly value: string;
}

export interface ActivityContext {
  readonly activity: FileActivity | undefined;
  /** Oldest commit time covered by the activity window. */
  readonly windowStart: number | null;
  readonly now: number;
  /** Set when the file is identical to the year-old probe (the probe's date). */
  readonly unchangedSince?: number | null;
  /** Set when the building is drawn as a ruin. */
  readonly ruin?: {
    readonly deletedAt: number | null;
    readonly deletedAfter: number | null;
  } | null;
}

/** Human-readable "last change" for a file, honest about what is known. */
export function lastChangeText(context: ActivityContext): string {
  const { activity, windowStart, now } = context;
  const unchangedSince = context.unchangedSince ?? null;
  if (unchangedSince !== null) {
    return t('info.lastChange.yearPlus', { date: formatDate(unchangedSince) });
  }
  const lastChange = activity?.lastChange ?? null;
  if (lastChange !== null) {
    return `${formatDate(lastChange)} (${formatRelativeTime(lastChange, now)})`;
  }
  const changedSince = activity?.changedSince ?? null;
  if (changedSince !== null) {
    return t('info.lastChange.after', { date: formatDate(changedSince) });
  }
  if (windowStart !== null) {
    return t('info.lastChange.before', { date: formatDate(windowStart) });
  }
  return t('info.unknown');
}

export function buildingRows(building: Building, context: ActivityContext): InfoRow[] {
  const rows: InfoRow[] = [];
  const ruin = context.ruin ?? null;
  if (ruin) {
    rows.push({ label: t('info.status'), value: t('info.ruin') });
    if (ruin.deletedAt !== null) {
      rows.push({ label: t('info.deleted'), value: formatDate(ruin.deletedAt) });
    } else if (ruin.deletedAfter !== null) {
      rows.push({
        label: t('info.deleted'),
        value: t('info.deletedAfter', { date: formatDate(ruin.deletedAfter) }),
      });
    }
    rows.push({ label: t('info.language'), value: building.language.name });
    rows.push({ label: t('info.size'), value: formatBytes(building.size, getLocale()) });
    return rows;
  }
  const unchangedSince = context.unchangedSince ?? null;
  const fixes = context.activity?.fixes ?? 0;
  if (unchangedSince !== null) {
    rows.push({
      label: t('info.status'),
      value: t('info.abandoned', { date: formatDate(unchangedSince) }),
    });
  } else if (fixes >= 2) {
    rows.push({ label: t('info.status'), value: t('info.onFire', { count: fixes }) });
  }
  if (building.fileCount > 1) {
    rows.push({ label: t('info.block'), value: tn('summary.files', building.fileCount) });
  }
  rows.push({ label: t('info.language'), value: building.language.name });
  rows.push({ label: t('info.size'), value: formatBytes(building.size, getLocale()) });
  if (building.language.category !== 'binary') {
    const lines = formatNumber(building.lines);
    rows.push({
      label: building.fileCount > 1 ? t('info.linesAverage') : t('info.lines'),
      value: building.linesExact ? lines : t('info.estimated', { value: lines }),
    });
  }
  if (building.fileCount === 1) {
    rows.push({ label: t('info.lastChange'), value: lastChangeText(context) });
    const activity = context.activity;
    if (activity?.lastMessage) {
      rows.push({ label: t('info.lastCommit'), value: activity.lastMessage });
    }
    if (activity && activity.commits > 0) {
      rows.push({ label: t('info.commits'), value: formatNumber(activity.commits) });
    }
    if (activity && activity.fixes > 0) {
      rows.push({ label: t('info.fixes'), value: formatNumber(activity.fixes) });
    }
  }
  return rows;
}

export function districtRows(district: DistrictLayout): InfoRow[] {
  return [{ label: t('info.files'), value: formatNumber(district.fileCount) }];
}

/** Link to the file on GitHub at the exact commit the city was built from. */
export function fileUrl(owner: string, name: string, commitSha: string, path: string): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `https://github.com/${owner}/${name}/blob/${commitSha}/${encoded}`;
}

/** Link to a path's commit history (works for deleted files too). */
export function historyUrl(owner: string, name: string, commitSha: string, path: string): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `https://github.com/${owner}/${name}/commits/${commitSha}/${encoded}`;
}
