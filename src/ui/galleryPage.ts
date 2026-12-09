import { formatRoute } from '../app/router.ts';
import { parseRepoInput } from '../github/repoRef.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, joinList, t, tn } from '../i18n/i18n.ts';
import type { CiState } from '../model/ci.ts';
import { weatherFor } from '../model/ci.ts';
import type { GalleryEntry, GalleryIndex } from '../snapshot/gallery.ts';
import { h, icon, replaceChildren } from './dom.ts';

const WEATHER_TEXT: Record<CiState, StringKey> = {
  passing: 'gallery.weather.passing',
  failing: 'gallery.weather.failing',
  running: 'gallery.weather.running',
  none: 'gallery.weather.none',
};

function compact(value: number): string {
  return formatNumber(value, { notation: 'compact', maximumFractionDigits: 1 });
}

/** Link to a gallery city (null for entries whose name is not a repository). */
export function galleryHref(entry: GalleryEntry): string | null {
  const repo = parseRepoInput(entry.fullName);
  return repo ? formatRoute({ kind: 'gallery', repo }) : null;
}

/** A real architectural plate when the maintainer has captured this exact
 * snapshot; freshly generated snapshots retain the data-derived skyline. */
export function galleryArt(entry: GalleryEntry): HTMLElement {
  const plate = entry.plate;
  if (!plate) return skylineView(entry);
  const art = h('div', { class: 'survey-plate', attrs: { 'aria-hidden': 'true' } });
  art.style.backgroundPosition = `${(plate.tile % 2) * 100}% ${Math.floor(plate.tile / 2) * 50}%`;
  return art;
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

function galleryCard(entry: GalleryEntry, index: number): HTMLElement | null {
  const href = galleryHref(entry);
  if (href === null) {
    return null;
  }
  const [owner = '', name = entry.fullName] = entry.fullName.split('/');
  const snapshotTime = Date.parse(entry.snapshotDate);
  return h(
    'li',
    { class: 'gallery-item' },
    h(
      'a',
      { class: 'gallery-card', attrs: { href } },
      h(
        'div',
        { class: 'gallery-art' },
        galleryArt(entry),
        h('span', {
          class: 'plate-number',
          text: formatNumber(index + 1, { minimumIntegerDigits: 2 }),
          attrs: { 'aria-hidden': 'true' },
        }),
        h('span', { class: 'plate-open', attrs: { 'aria-hidden': 'true' } }, icon('arrow')),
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
                    style: `flex-grow:${language.share};background:${language.color}`,
                  },
                }),
              ),
            )
          : null,
        h('p', {
          class: 'gallery-card-stats',
          text: joinList([
            `★ ${compact(entry.stars)}`,
            tn('summary.files', entry.files, { count: compact(entry.files) }),
            t('gallery.lines', { count: compact(entry.lines) }),
            t('gallery.roads', { count: compact(entry.roads) }),
          ]),
        }),
        h('p', {
          class: 'gallery-card-meta',
          text: joinList([
            t(WEATHER_TEXT[entry.ci]),
            Number.isNaN(snapshotTime)
              ? ''
              : t('gallery.snapshot', { date: formatDate(snapshotTime) }),
          ]),
        }),
      ),
    ),
  );
}

/** Full-page grid of precomputed cities, shown over the 3D stage. */
export class GalleryPage {
  readonly element: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly status: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly filter: HTMLInputElement;
  private index: GalleryIndex | null = null;
  private retry: (() => void) | null = null;

  constructor(onClose: () => void) {
    this.heading = h('h2', {
      class: 'gallery-title',
      id: 'gallery-title',
      i18n: 'gallery.title',
      attrs: { tabindex: -1 },
    });
    this.status = h('div', { class: 'gallery-status', attrs: { 'aria-live': 'polite' } });
    this.grid = h('ul', { class: 'gallery-grid' });
    this.filter = h('input', {
      class: 'text-input atlas-filter',
      attrs: { type: 'search', dir: 'auto', autocomplete: 'off' },
      i18nAttrs: { placeholder: 'atlas.search', 'aria-label': 'atlas.search' },
      on: {
        input: () => {
          this.render();
        },
      },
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
          h('button', {
            class: 'icon-button gallery-close',
            text: '✕',
            attrs: { type: 'button' },
            i18nAttrs: { 'aria-label': 'gallery.close', title: 'gallery.close' },
            on: { click: onClose },
          }),
        ),
        h(
          'div',
          { class: 'gallery-toolbar' },
          h('div', { class: 'atlas-filter-wrap' }, icon('search'), this.filter),
          this.status,
        ),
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

  private render(): void {
    if (this.retry) {
      const retry = this.retry;
      replaceChildren(
        this.status,
        h('p', { class: 'card-text', text: t('gallery.unavailable') }),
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
          'div',
          { class: 'progress-row' },
          h('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }),
          h('span', { text: t('gallery.loading') }),
        ),
      );
      return;
    }
    const query = this.filter.value.trim().toLowerCase();
    const cards = this.index.repos.flatMap((entry, index) => {
      const terms = [entry.fullName, ...entry.languages.map((language) => language.name)];
      if (query && !terms.some((term) => term.toLowerCase().includes(query))) return [];
      const card = galleryCard(entry, index);
      return card ? [card] : [];
    });
    replaceChildren(
      this.status,
      cards.length
        ? t('atlas.counter', { shown: cards.length, total: this.index.repos.length })
        : t(query ? 'atlas.noMatch' : 'gallery.empty'),
    );
    replaceChildren(this.grid, ...cards);
  }

  hide(): void {
    this.element.hidden = true;
  }
}
