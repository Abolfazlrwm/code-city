import type { CiState } from '../model/ci.ts';
import type { CityModel } from '../model/cityModel.ts';
import { isGeneratedFile, languageByName } from '../model/languages.ts';

/** Editorial shelves for the gallery (set in scripts/gallery-catalog.json). */
export const GALLERY_CATEGORIES = ['ui', 'web', 'tooling', 'data', 'systems', 'language'] as const;
export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];

/** Color for languages GitHub reports but the language table does not know. */
const UNKNOWN_LANGUAGE_COLOR = '#8b949e';

const CI_STATES: readonly CiState[] = ['passing', 'failing', 'running', 'none'];

export interface GalleryLanguage {
  readonly name: string;
  /** Share of the repository's bytes (0–1). */
  readonly share: number;
  readonly color: string;
}

/** One city in the gallery index (public/gallery/index.json). */
export interface GalleryEntry {
  readonly slug: string;
  readonly fullName: string;
  readonly description: string | null;
  readonly stars: number;
  /** Today's files, lines of code and dependency roads. */
  readonly files: number;
  readonly lines: number;
  readonly roads: number;
  /** CI state when the snapshot was taken (the city's weather). */
  readonly ci: CiState;
  readonly languages: readonly GalleryLanguage[];
  /** A small skyline for the gallery card: [height 0–1, color] per tower. */
  readonly skyline: readonly (readonly [number, string])[];
  /** Head commit date and snapshot time (ISO 8601). */
  readonly headDate: string;
  readonly snapshotDate: string;
  /** Size of the snapshot file in bytes. */
  readonly bytes: number;
  /**
   * A rendered picture of this exact snapshot (public/gallery/plates/<slug>.webp).
   * Refreezing the entry drops it until the plates are rendered again.
   */
  readonly plate?: { readonly head: string };
  /** Editorial shelf and pick, from the curated catalog. */
  readonly category?: GalleryCategory;
  readonly featured?: boolean;
  /**
   * Recent pace: commits per week over the sampled window of recent commits
   * (null when the snapshot has no activity window).
   */
  readonly pace?: number | null;
}

export interface GalleryIndex {
  readonly generatedAt: string;
  readonly repos: readonly GalleryEntry[];
}

/** `owner__name`, safe for file names and URLs. */
export function gallerySlug(owner: string, name: string): string {
  return `${owner}__${name}`.toLowerCase().replace(/[^a-z0-9_.-]/g, '-');
}

/** Slugs come from a URL: accept only what gallerySlug produces. */
export function isGallerySlug(value: string): boolean {
  return /^[a-z0-9_.-]+__[a-z0-9_.-]+$/.test(value) && !value.includes('..');
}

/** The biggest languages by bytes, with GitHub's colors. */
export function topLanguages(
  languages: Readonly<Record<string, number>>,
  count = 4,
): GalleryLanguage[] {
  const total = Object.values(languages).reduce((sum, bytes) => sum + bytes, 0);
  if (total <= 0) {
    return [];
  }
  return Object.entries(languages)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, count)
    .map(([name, bytes]) => ({
      name,
      share: Math.round((bytes / total) * 1000) / 1000,
      color: languageByName(name)?.color ?? UNKNOWN_LANGUAGE_COLOR,
    }));
}

/**
 * A cross-section of the city: today's files in path order, cut into `bars`
 * runs, keeping the tallest tower of each run (square-root heights, like the
 * city's default scale).
 */
export function skyline(model: CityModel, bars = 28): [number, string][] {
  const towers = model.buildings
    .filter(
      (building) =>
        building.atHead &&
        building.fileCount === 1 &&
        building.language.category !== 'binary' &&
        !isGeneratedFile(building.path),
    )
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (towers.length === 0) {
    return [];
  }
  const run = Math.ceil(towers.length / Math.min(bars, towers.length));
  const tallest = [];
  for (let start = 0; start < towers.length; start += run) {
    const best = towers
      .slice(start, start + run)
      .reduce((top, building) => (building.lines > top.lines ? building : top));
    tallest.push(best);
  }
  const max = Math.sqrt(Math.max(1, ...tallest.map((building) => building.lines)));
  return tallest.map((building) => [
    Math.max(0.04, Math.round((Math.sqrt(building.lines) / max) * 100) / 100),
    building.language.color,
  ]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBar(value: unknown): value is [number, string] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'string'
  );
}

function readPlate(raw: unknown): GalleryEntry['plate'] {
  if (!isRecord(raw)) return undefined;
  const { head } = raw;
  if (typeof head !== 'string' || !/^[a-f0-9]{40}$/i.test(head)) return undefined;
  return { head };
}

/**
 * Commits per week over a snapshot's activity window: the span from the
 * oldest commit of the window to the head commit.
 */
export function commitPace(
  windowCommits: number,
  windowStart: number | null,
  headTime: number,
): number | null {
  if (windowStart === null || !Number.isFinite(headTime) || windowCommits <= 0) return null;
  const days = Math.max(1, (headTime - windowStart) / 86_400_000);
  return Math.round((windowCommits / days) * 7 * 10) / 10;
}

/** Import links per file: how tightly the files of a city are wired together. */
export function coupling(entry: Pick<GalleryEntry, 'roads' | 'files'>): number {
  return entry.files > 0 ? entry.roads / entry.files : 0;
}

function readEntry(value: unknown): GalleryEntry | null {
  if (!isRecord(value)) {
    return null;
  }
  const { slug, fullName, stars, files, lines, roads, ci, languages, skyline: bars } = value;
  if (
    typeof slug !== 'string' ||
    !isGallerySlug(slug) ||
    typeof fullName !== 'string' ||
    typeof stars !== 'number' ||
    typeof files !== 'number' ||
    typeof lines !== 'number' ||
    typeof roads !== 'number'
  ) {
    return null;
  }
  const str = (field: unknown): string => (typeof field === 'string' ? field : '');
  const plate = readPlate(value.plate);
  const category = GALLERY_CATEGORIES.find((name) => name === value.category);
  const pace = typeof value.pace === 'number' && Number.isFinite(value.pace) ? value.pace : null;
  return {
    slug,
    fullName,
    description: typeof value.description === 'string' ? value.description : null,
    stars,
    files,
    lines,
    roads,
    ci: CI_STATES.find((state) => state === ci) ?? 'none',
    languages: Array.isArray(languages)
      ? languages.filter(isRecord).map((language) => ({
          name: str(language.name),
          share: typeof language.share === 'number' ? language.share : 0,
          color: str(language.color) || UNKNOWN_LANGUAGE_COLOR,
        }))
      : [],
    skyline: Array.isArray(bars) ? bars.filter(isBar) : [],
    headDate: str(value.headDate),
    snapshotDate: str(value.snapshotDate),
    bytes: typeof value.bytes === 'number' ? value.bytes : 0,
    ...(plate ? { plate } : {}),
    ...(category ? { category } : {}),
    ...(value.featured === true ? { featured: true } : {}),
    pace,
  };
}

/** Validate the gallery index, dropping entries that are malformed. */
export function readGalleryIndex(json: unknown): GalleryIndex {
  if (!isRecord(json) || !Array.isArray(json.repos)) {
    throw new Error('Invalid gallery index');
  }
  return {
    generatedAt: typeof json.generatedAt === 'string' ? json.generatedAt : '',
    repos: json.repos.map(readEntry).filter((entry) => entry !== null),
  };
}
