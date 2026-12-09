import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, t, tn } from '../i18n/i18n.ts';
import type { GalleryEntry } from '../snapshot/gallery.ts';
import type { IconName } from './dom.ts';
import { h, icon, replaceChildren } from './dom.ts';
import { galleryArt, galleryHref } from './galleryPage.ts';

const KEY: readonly [IconName, StringKey, StringKey][] = [
  ['atlas', 'atlas.towers', 'atlas.lines'],
  ['network', 'atlas.streets', 'atlas.imports'],
  ['spark', 'atlas.activity', 'atlas.commits'],
];

/** An atlas cover backed by real gallery captures, not a generic sample city. */
export class WelcomeCard {
  readonly element: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly shelf: HTMLElement;
  private readonly enter: HTMLAnchorElement;
  private readonly tour = h('a', {
    class: 'cover-link',
    i18n: 'tour.openSample',
    attrs: { href: '#/gallery' },
  });
  private entries: readonly GalleryEntry[] = [];
  private chosen = 0;

  constructor() {
    this.preview = h('div', { class: 'atlas-feature' });
    this.shelf = h('div', {
      class: 'atlas-shelf',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'atlas.collection' },
    });
    this.enter = h(
      'a',
      { class: 'button primary cover-enter', attrs: { href: '#/gallery' } },
      h('span', { i18n: 'atlas.enter' }),
      icon('arrow'),
    );
    this.element = h(
      'section',
      { class: 'atlas-cover welcome-card', attrs: { 'aria-labelledby': 'welcome-title' } },
      h(
        'div',
        { class: 'atlas-shell' },
        h(
          'div',
          { class: 'edition-rule' },
          h('span', { class: 'atlas-eyebrow', i18n: 'atlas.edition' }),
          h('span', { class: 'edition-line', attrs: { 'aria-hidden': 'true' } }),
          h('span', {
            class: 'atlas-count',
            attrs: { dir: 'ltr', 'aria-hidden': 'true' },
            text: 'CC / 3D',
          }),
        ),
        h(
          'div',
          { class: 'atlas-spread' },
          h(
            'div',
            { class: 'atlas-copy' },
            h(
              'h2',
              { id: 'welcome-title', class: 'cover-title' },
              h('span', { i18n: 'atlas.cover.a' }),
              h('em', { i18n: 'atlas.cover.b' }),
            ),
            h('p', { class: 'cover-blurb', i18n: 'atlas.cover.text' }),
            h('div', { class: 'cover-actions' }, this.enter, this.tour),
            h(
              'dl',
              { class: 'cover-key', i18nAttrs: { 'aria-label': 'atlas.guide' } },
              ...KEY.map(([glyph, title, meaning]) =>
                h(
                  'div',
                  {},
                  h('dt', {}, icon(glyph), h('span', { i18n: title })),
                  h('dd', { i18n: meaning }),
                ),
              ),
            ),
          ),
          this.preview,
        ),
        h(
          'section',
          { class: 'atlas-collection', attrs: { 'aria-labelledby': 'atlas-collection-label' } },
          h('h3', {
            id: 'atlas-collection-label',
            class: 'atlas-eyebrow',
            i18n: 'atlas.collection',
          }),
          this.shelf,
          h(
            'a',
            { class: 'collection-link', attrs: { href: '#/gallery' } },
            h('span', { i18n: 'atlas.browse' }),
            icon('arrow', 15),
          ),
        ),
      ),
    );
    this.element.hidden = true;
    this.refresh();
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  setGallery(entries: readonly GalleryEntry[]): void {
    const slug = this.entries[this.chosen]?.slug ?? 'gin-gonic__gin';
    this.entries = entries;
    this.chosen = Math.max(
      0,
      entries.findIndex((entry) => entry.slug === slug),
    );
    this.refresh();
  }

  refresh(): void {
    replaceChildren(
      this.shelf,
      ...this.entries.map((entry, i) => {
        const button = h(
          'button',
          {
            class: 'shelf-item',
            attrs: {
              type: 'button',
              'aria-pressed': String(i === this.chosen),
              'aria-label': t('atlas.select', { repo: entry.fullName }),
            },
            on: {
              click: () => {
                this.choose(i);
              },
            },
          },
          h('span', {
            class: 'shelf-index',
            text: formatNumber(i + 1, { minimumIntegerDigits: 2 }),
          }),
          h('bdi', { text: entry.fullName, attrs: { dir: 'ltr' } }),
        );
        button.style.setProperty('--language-ink', entry.languages[0]?.color ?? '#80959c');
        return button;
      }),
    );
    this.choose(this.chosen);
  }

  private choose(i: number): void {
    this.chosen = i;
    const entry = this.entries[i];
    for (const [index, button] of Array.from(this.shelf.children).entries()) {
      button.setAttribute('aria-pressed', String(index === i));
    }
    this.enter.hidden = !entry;
    this.tour.hidden = !entry;
    if (!entry) {
      replaceChildren(
        this.preview,
        h(
          'div',
          { class: 'cover-pending' },
          icon('atlas', 48),
          h('span', { i18n: 'atlas.collection' }),
        ),
      );
      return;
    }
    const href = galleryHref(entry) ?? '#/gallery';
    this.enter.href = href;
    this.tour.href = `${href}/tour`;
    this.enter.setAttribute('aria-label', `${t('atlas.enter')}: ${entry.fullName}`);
    const date = Date.parse(entry.snapshotDate);
    replaceChildren(
      this.preview,
      h(
        'div',
        { class: 'plate-strip' },
        h(
          'span',
          {},
          h('i', { class: 'survey-pin', attrs: { 'aria-hidden': 'true' } }),
          t('atlas.preview'),
        ),
        h('bdi', {
          attrs: { dir: 'ltr' },
          text: `${formatNumber(i + 1, { minimumIntegerDigits: 2 })} / ${formatNumber(this.entries.length, { minimumIntegerDigits: 2 })}`,
        }),
      ),
      h(
        'a',
        {
          class: 'cover-art',
          attrs: { href, 'aria-label': `${t('atlas.enter')}: ${entry.fullName}` },
        },
        galleryArt(entry),
        h('span', { class: 'plate-corner corner-nw', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'plate-corner corner-se', attrs: { 'aria-hidden': 'true' } }),
      ),
      h(
        'div',
        { class: 'featured-caption', attrs: { 'aria-live': 'polite' } },
        h(
          'div',
          { class: 'featured-name' },
          h('small', { class: 'atlas-eyebrow', text: t('atlas.featured') }),
          h('bdi', { attrs: { dir: 'ltr' }, text: entry.fullName }),
        ),
        h(
          'div',
          { class: 'featured-facts' },
          h('span', { text: tn('summary.files', entry.files) }),
          h('span', { text: t('gallery.roads', { count: entry.roads }) }),
          Number.isNaN(date)
            ? null
            : h('time', { attrs: { datetime: entry.snapshotDate }, text: formatDate(date) }),
        ),
      ),
    );
  }

  show(): void {
    this.element.hidden = false;
  }
  hide(): void {
    this.element.hidden = true;
  }
}
