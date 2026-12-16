import type { GalleryCategory, GalleryEntry } from './gallery.ts';
import { coupling, GALLERY_CATEGORIES } from './gallery.ts';

export type DiscoverSort = 'featured' | 'stars' | 'files' | 'complexity' | 'activity';
export const DISCOVER_SORTS: readonly DiscoverSort[] = [
  'featured',
  'stars',
  'files',
  'complexity',
  'activity',
];

/** A shelf: everything, the curated picks, the fastest-moving, or an editorial category. */
export type DiscoverShelf = 'all' | 'featured' | 'trending' | GalleryCategory;

export interface DiscoverQuery {
  readonly text: string;
  readonly shelf: DiscoverShelf;
  /** Primary language (by bytes), or null for any. */
  readonly language: string | null;
  readonly sort: DiscoverSort;
}

export const DEFAULT_QUERY: DiscoverQuery = {
  text: '',
  shelf: 'all',
  language: null,
  sort: 'featured',
};

/** How many of the fastest-moving cities count as trending. */
export const TRENDING_SIZE = 3;

/** The cities with the most commits per week in their sampled window. */
export function trendingSlugs(entries: readonly GalleryEntry[]): Set<string> {
  return new Set(
    entries
      .filter((entry) => (entry.pace ?? 0) > 0)
      .sort((a, b) => (b.pace ?? 0) - (a.pace ?? 0) || a.fullName.localeCompare(b.fullName))
      .slice(0, TRENDING_SIZE)
      .map((entry) => entry.slug),
  );
}

export function primaryLanguage(entry: GalleryEntry): string | null {
  return entry.languages[0]?.name ?? null;
}

export interface LanguageFacet {
  readonly name: string;
  readonly color: string;
  readonly count: number;
}

/** Primary languages present, most common first. */
export function languageFacets(entries: readonly GalleryEntry[]): LanguageFacet[] {
  const facets = new Map<string, { name: string; color: string; count: number }>();
  for (const entry of entries) {
    const language = entry.languages[0];
    if (!language) continue;
    const facet = facets.get(language.name) ?? {
      name: language.name,
      color: language.color,
      count: 0,
    };
    facet.count++;
    facets.set(language.name, facet);
  }
  return [...facets.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Shelves worth offering: only those with at least one city. */
export function shelfFacets(entries: readonly GalleryEntry[]): DiscoverShelf[] {
  const shelves: DiscoverShelf[] = ['all'];
  if (entries.some((entry) => entry.featured === true)) shelves.push('featured');
  if (trendingSlugs(entries).size > 0) shelves.push('trending');
  for (const category of GALLERY_CATEGORIES) {
    if (entries.some((entry) => entry.category === category)) shelves.push(category);
  }
  return shelves;
}

function compare(sort: DiscoverSort): (a: GalleryEntry, b: GalleryEntry) => number {
  switch (sort) {
    case 'featured':
      return (a, b) =>
        Number(b.featured === true) - Number(a.featured === true) || b.stars - a.stars;
    case 'stars':
      return (a, b) => b.stars - a.stars;
    case 'files':
      return (a, b) => b.files - a.files;
    case 'complexity':
      return (a, b) => coupling(b) - coupling(a) || b.files - a.files;
    case 'activity':
      // Cities without an activity window go last.
      return (a, b) => (b.pace ?? -1) - (a.pace ?? -1);
  }
}

/** Fold keyboard variants for matching only; never alter the displayed repository data. */
function searchKey(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u061c\u0640\u200c-\u200f]|[\u064b-\u0652]|\u0670/gu, '')
    .replace(/[يى]/gu, 'ی')
    .replace(/ك/gu, 'ک')
    .replace(/[٠-٩۰-۹]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10));
}

/** All terms must match the same city, but may come from different fields. */
export function discover(
  entries: readonly GalleryEntry[],
  query: DiscoverQuery,
  categoryLabel?: (category: GalleryCategory) => string,
): GalleryEntry[] {
  const terms = searchKey(query.text).split(/\s+/u).filter(Boolean);
  const trending = query.shelf === 'trending' ? trendingSlugs(entries) : null;
  const order = compare(query.sort);
  return entries
    .filter((entry) => {
      if (terms.length > 0) {
        const haystack = searchKey(
          [
            entry.fullName,
            entry.description ?? '',
            entry.category ?? '',
            entry.category ? (categoryLabel?.(entry.category) ?? '') : '',
            ...entry.languages.map((language) => language.name),
          ].join(' '),
        );
        if (!terms.every((term) => haystack.includes(term))) return false;
      }
      if (query.language !== null && primaryLanguage(entry) !== query.language) return false;
      switch (query.shelf) {
        case 'all':
          return true;
        case 'featured':
          return entry.featured === true;
        case 'trending':
          return trending?.has(entry.slug) === true;
        default:
          return entry.category === query.shelf;
      }
    })
    .sort((a, b) => order(a, b) || a.fullName.localeCompare(b.fullName));
}
