import { formatRoute } from '../app/router.ts';
import { parseRepoInput } from '../github/repoRef.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, joinList, t, tn } from '../i18n/i18n.ts';
import type { CiState } from '../model/ci.ts';
import { weatherFor } from '../model/ci.ts';
import type { DiscoverQuery, DiscoverShelf, DiscoverSort } from '../snapshot/discover.ts';
import {
  DEFAULT_QUERY,
  discover,
  DISCOVER_SORTS,
  languageFacets,
  shelfFacets,
  trendingSlugs,
} from '../snapshot/discover.ts';
import type { GalleryEntry, GalleryIndex } from '../snapshot/gallery.ts';
import { coupling } from '../snapshot/gallery.ts';
import { h, icon, replaceChildren } from './dom.ts';

const CI_TEXT: Record<CiState, StringKey> = {
  passing: 'gallery.weather.passing',
  failing: 'gallery.weather.failing',
  running: 'gallery.weather.running',
  none: 'gallery.weather.none',
};

const SORT_TEXT: Record<DiscoverSort, StringKey> = {
  featured: 'discover.sort.featured',
  stars: 'discover.sort.stars',
  files: 'discover.sort.files',
  complexity: 'discover.sort.complexity',
  activity: 'discover.sort.activity',
};

function compact(value: number): string {
  return formatNumber(value, { notation: 'compact', maximumFractionDigits: 1 });
}

/** Link to a gallery city (null for entries whose name is not a repository). */
export function galleryHref(entry: GalleryEntry): string | null {
  const repo = parseRepoInput(entry.fullName);
  return repo ? formatRoute({ kind: 'gallery', repo }) : null;
}

/** Address of a city's rendered plate (only valid when `entry.plate` is set). */
export function plateUrl(entry: GalleryEntry): string {
  return `${import.meta.env.BASE_URL}gallery/plates/${entry.slug}.webp`;
}

/** The rendered plate of this exact snapshot, or the data-derived skyline. */
export function galleryArt(entry: GalleryEntry): HTMLElement {
  if (!entry.plate) return skylineView(entry);
  return h('img', {
    class: 'gallery-plate',
    attrs: {
      src: plateUrl(entry),
      alt: '',
      loading: 'lazy',
      decoding: 'async',
      width: 960,
      height: 540,
    },
  });
}

/** A tiny skyline under the city's weather: one tower per run of files. */
function skylineView(entry: GalleryEntry): HTMLElement {
  return h(
    'div',
    {
      class: 'skyline',
      dataset: { weather: weatherFor(entry.ci) },
      attrs: { 'aria-hidden': 'true' },
    },
    ...entry.skyline.map(([height, color]) =>
      h('span', {
        class: 'skyline-tower',
        attrs: { style: `height:${Math.round(height * 100)}%;background-color:${color}` },
      }),
    ),
  );
}

function metric(label: StringKey, value: string, title?: string): HTMLElement {
  return h(
    'div',
    { title },
    h('dt', { i18n: label }),
    h('dd', { text: value, attrs: { dir: 'ltr' } }),
  );
}

function galleryCard(
  entry: GalleryEntry,
  index: number,
  trending: boolean,
  featuredRow: boolean,
): HTMLElement | null {
  const href = galleryHref(entry);
  if (href === null) return null;
  const [owner = '', name = entry.fullName] = entry.fullName.split('/');
  const snapshotTime = Date.parse(entry.snapshotDate);
  const badges = [
    entry.featured === true
      ? h('span', { class: 'gallery-badge', i18n: 'discover.badge.featured' })
      : null,
    trending
      ? h('span', { class: 'gallery-badge is-trending', i18n: 'discover.badge.trending' })
      : null,
  ].filter((badge) => badge !== null);
  return h(
    'li',
    { class: featuredRow ? 'gallery-item is-featured' : 'gallery-item' },
    h(
      'a',
      { class: 'gallery-card', attrs: { href } },
      h(
        'div',
        { class: 'gallery-art', attrs: { 'aria-hidden': 'true' } },
        galleryArt(entry),
        h('span', {
          class: 'plate-number',
          text: formatNumber(index + 1, { minimumIntegerDigits: 2 }),
        }),
        badges.length > 0 ? h('span', { class: 'gallery-badges' }, ...badges) : null,
        h('span', { class: 'plate-open' }, icon('arrow')),
      ),
      h(
        'div',
        { class: 'gallery-card-body' },
        h(
          'h3',
          { class: 'gallery-card-title', attrs: { dir: 'ltr' } },
          h('span', { class: 'muted', text: `${owner}/` }),
          name,
        ),
        entry.description
          ? h('p', {
              class: 'gallery-card-text bidi',
              text: entry.description,
              attrs: { dir: 'auto' },
            })
          : null,
        entry.languages.length > 0
          ? h(
              'div',
              { class: 'language-bar', attrs: { 'aria-hidden': 'true' } },
              ...entry.languages.map((language) =>
                h('span', {
                  class: 'language-segment',
                  attrs: {
                    style: `flex-grow:${String(language.share)};background:${language.color}`,
                  },
                }),
              ),
            )
          : null,
        h(
          'dl',
          { class: 'gallery-metrics' },
          metric('discover.metric.files', compact(entry.files)),
          metric('discover.metric.lines', compact(entry.lines)),
          metric(
            'discover.metric.coupling',
            formatNumber(coupling(entry), { maximumFractionDigits: 2, minimumFractionDigits: 2 }),
            t('discover.metric.couplingTitle'),
          ),
          metric(
            'discover.metric.pace',
            entry.pace === null || entry.pace === undefined
              ? '—'
              : formatNumber(entry.pace, { maximumFractionDigits: 1 }),
            t('discover.metric.paceTitle'),
          ),
        ),
        h(
          'p',
          { class: 'gallery-card-meta' },
          h('span', {
            class: 'ci-dot',
            dataset: { state: entry.ci },
            attrs: { 'aria-hidden': 'true' },
          }),
          joinList([
            t(CI_TEXT[entry.ci]),
            entry.category ? t(`discover.shelf.${entry.category}` as StringKey) : '',
            tn('summary.stars', entry.stars, { count: compact(entry.stars) }),
            Number.isNaN(snapshotTime)
              ? ''
              : t('gallery.snapshot', { date: formatDate(snapshotTime) }),
          ]),
        ),
      ),
    ),
  );
}

/** Discover: the gallery of precomputed cities, searchable, filterable and sortable. */
export class GalleryPage {
  readonly element: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly status: HTMLElement;
  private readonly featured: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly filter: HTMLInputElement;
  private readonly sort: HTMLSelectElement;
  private readonly shelves: HTMLElement;
  private readonly languages: HTMLElement;
  private index: GalleryIndex | null = null;
  private retry: (() => void) | null = null;
  private query: DiscoverQuery = DEFAULT_QUERY;

  constructor(onClose: () => void) {
    this.heading = h('h2', {
      class: 'gallery-title',
      id: 'gallery-title',
      i18n: 'gallery.title',
      attrs: { tabindex: -1 },
    });
    this.status = h('p', { class: 'gallery-status', attrs: { 'aria-live': 'polite' } });
    this.featured = h('section', {
      class: 'discover-featured',
      attrs: { 'aria-labelledby': 'discover-featured-title' },
    });
    this.grid = h('ul', { class: 'gallery-grid' });
    this.filter = h('input', {
      class: 'text-input atlas-filter',
      attrs: { type: 'search', dir: 'auto', autocomplete: 'off' },
      i18nAttrs: { placeholder: 'atlas.search', 'aria-label': 'atlas.search' },
      on: {
        input: () => {
          this.update({ text: this.filter.value });
        },
      },
    });
    this.sort = h('select', {
      class: 'text-input discover-sort',
      id: 'discover-sort',
      on: {
        change: () => {
          const sort = DISCOVER_SORTS.find((value) => value === this.sort.value) ?? 'featured';
          this.update({ sort });
        },
      },
    });
    this.shelves = h('div', {
      class: 'chip-row',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'discover.shelves' },
    });
    this.languages = h('div', {
      class: 'chip-row',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'discover.languages' },
    });
    this.element = h(
      'section',
      { class: 'gallery-page', attrs: { 'aria-labelledby': 'gallery-title' } },
      h(
        'div',
        { class: 'gallery-inner' },
        h(
          'header',
          { class: 'gallery-header' },
          h(
            'div',
            {},
            h('span', { class: 'atlas-eyebrow', i18n: 'atlas.edition' }),
            this.heading,
            h('p', { class: 'gallery-intro', i18n: 'gallery.intro' }),
          ),
          h(
            'button',
            {
              class: 'button ghost icon-only gallery-close',
              attrs: { type: 'button' },
              i18nAttrs: { 'aria-label': 'gallery.close', title: 'gallery.close' },
              on: { click: onClose },
            },
            icon('close'),
          ),
        ),
        h(
          'div',
          { class: 'gallery-toolbar' },
          h('div', { class: 'atlas-filter-wrap' }, icon('search'), this.filter),
          h(
            'div',
            { class: 'discover-sort-wrap' },
            h('label', { attrs: { for: 'discover-sort' }, i18n: 'discover.sortLabel' }),
            this.sort,
          ),
        ),
        h('div', { class: 'discover-filters' }, this.shelves, this.languages),
        this.featured,
        this.status,
        this.grid,
      ),
    );
    this.element.hidden = true;
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  /** Open the page (with a spinner until the index arrives). */
  open(): void {
    const wasHidden = this.element.hidden;
    this.element.hidden = false;
    if (wasHidden) {
      this.heading.focus();
    }
    if (!this.index) {
      this.retry = null;
      this.render();
    }
  }

  showIndex(index: GalleryIndex): void {
    this.index = index;
    this.retry = null;
    this.render();
  }

  showError(onRetry: () => void): void {
    this.retry = onRetry;
    this.render();
  }

  /** Redraw in the current language. */
  refresh(): void {
    this.render();
  }

  hide(): void {
    this.element.hidden = true;
  }

  private update(patch: Partial<DiscoverQuery>): void {
    this.query = { ...this.query, ...patch };
    // The facets depend on the index and locale, not the active filters.
    // Leave the focused button in the document while updating its state.
    this.render(false);
  }

  private chip(label: string, value: string, onPress: () => void, swatch?: string): HTMLElement {
    return h(
      'button',
      {
        class: 'chip',
        attrs: { type: 'button', value },
        on: { click: onPress },
      },
      swatch
        ? h('span', {
            class: 'swatch',
            attrs: { style: `background:${swatch}`, 'aria-hidden': 'true' },
          })
        : null,
      h('span', { text: label }),
    );
  }

  private renderControls(entries: readonly GalleryEntry[]): void {
    replaceChildren(
      this.sort,
      ...DISCOVER_SORTS.map((sort) =>
        h('option', {
          text: t(SORT_TEXT[sort]),
          attrs: { value: sort, selected: sort === this.query.sort },
        }),
      ),
    );
    replaceChildren(
      this.shelves,
      ...shelfFacets(entries).map((shelf: DiscoverShelf) =>
        this.chip(t(`discover.shelf.${shelf}` as StringKey), shelf, () => {
          this.update({ shelf });
        }),
      ),
    );
    replaceChildren(
      this.languages,
      this.chip(t('discover.anyLanguage'), '', () => {
        this.update({ language: null });
      }),
      ...languageFacets(entries).map((facet) =>
        this.chip(
          `${facet.name} ${formatNumber(facet.count)}`,
          facet.name,
          () => {
            this.update({ language: this.query.language === facet.name ? null : facet.name });
          },
          facet.color,
        ),
      ),
    );
  }

  private syncControls(): void {
    this.sort.value = this.query.sort;
    for (const button of this.shelves.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === this.query.shelf));
    }
    for (const button of this.languages.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === (this.query.language ?? '')));
    }
  }

  private render(rebuildControls = true): void {
    if (this.retry) {
      const retry = this.retry;
      replaceChildren(this.featured);
      replaceChildren(this.grid);
      replaceChildren(
        this.status,
        h('span', { text: t('gallery.unavailable') }),
        ' ',
        h('button', {
          class: 'button primary',
          text: t('error.retry'),
          attrs: { type: 'button' },
          on: { click: retry },
        }),
      );
      return;
    }
    if (!this.index) {
      replaceChildren(
        this.status,
        h(
          'span',
          { class: 'progress-row' },
          h('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }),
          h('span', { text: t('gallery.loading') }),
        ),
      );
      return;
    }
    const entries = this.index.repos;
    if (rebuildControls) this.renderControls(entries);
    this.syncControls();
    const trending = trendingSlugs(entries);
    const results = discover(entries, this.query, (category) =>
      t(`discover.shelf.${category}` as StringKey),
    );
    const untouched =
      this.query.text.trim() === '' &&
      this.query.shelf === 'all' &&
      this.query.language === null &&
      this.query.sort === 'featured';
    // The front page leads with the curated picks; the grid then lists the rest.
    const picks = untouched ? results.filter((entry) => entry.featured === true) : [];
    const rest = untouched ? results.filter((entry) => entry.featured !== true) : results;
    const numberOf = new Map(entries.map((entry, i) => [entry.slug, i]));
    const card = (entry: GalleryEntry, featuredRow: boolean): HTMLElement | null =>
      galleryCard(entry, numberOf.get(entry.slug) ?? 0, trending.has(entry.slug), featuredRow);
    this.featured.hidden = picks.length === 0;
    replaceChildren(
      this.featured,
      h('h3', {
        class: 'discover-heading',
        id: 'discover-featured-title',
        i18n: 'discover.featured',
      }),
      h('ul', { class: 'gallery-grid featured-grid' }, ...picks.map((entry) => card(entry, true))),
    );
    replaceChildren(
      this.status,
      results.length > 0
        ? t('atlas.counter', { shown: results.length, total: entries.length })
        : entries.length === 0
          ? t('gallery.empty')
          : t('atlas.noMatch'),
      !untouched && entries.length > 0
        ? h('button', {
            class: 'button ghost discover-clear',
            text: t('discover.clear'),
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.filter.value = '';
                this.update(DEFAULT_QUERY);
                this.filter.focus();
              },
            },
          })
        : null,
    );
    replaceChildren(this.grid, ...rest.map((entry) => card(entry, false)));
  }
}
