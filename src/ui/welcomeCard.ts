import type { StringKey } from '../i18n/en.ts';
import type { GalleryEntry } from '../snapshot/gallery.ts';
import { h, replaceChildren } from './dom.ts';
import { galleryHref } from './galleryPage.ts';

const LEGEND: readonly [icon: string, key: StringKey][] = [
  ['🏢', 'home.legend.height'],
  ['🎨', 'home.legend.color'],
  ['💡', 'home.legend.windows'],
  ['🛣️', 'home.legend.roads'],
  ['⛅', 'home.legend.weather'],
];

/** First thing a visitor sees: what the city means and where to start. */
export class WelcomeCard {
  readonly element: HTMLElement;
  private readonly picks: HTMLElement;
  private readonly picksIntro: HTMLElement;

  constructor() {
    this.picksIntro = h('p', { class: 'card-text', i18n: 'home.gallery' });
    this.picks = h('ul', { class: 'chip-list' });
    this.picksIntro.hidden = true;
    this.picks.hidden = true;
    this.element = h(
      'section',
      { class: 'card welcome-card', attrs: { 'aria-labelledby': 'welcome-title' } },
      h('h2', { class: 'card-title', id: 'welcome-title', i18n: 'home.title' }),
      h('p', { class: 'card-text', i18n: 'home.body' }),
      h(
        'ul',
        { class: 'welcome-legend' },
        ...LEGEND.map(([icon, key]) =>
          h(
            'li',
            {},
            h('span', { text: icon, attrs: { 'aria-hidden': 'true' } }),
            h('span', { i18n: key }),
          ),
        ),
      ),
      this.picksIntro,
      this.picks,
      h('a', {
        class: 'button primary',
        i18n: 'gallery.browse',
        attrs: { href: '#/gallery' },
      }),
    );
    this.element.hidden = true;
  }

  /** Offer the gallery's cities as one-click examples. */
  setGallery(entries: readonly GalleryEntry[]): void {
    const chips = entries.flatMap((entry) => {
      const href = galleryHref(entry);
      return href === null
        ? []
        : [
            h(
              'li',
              {},
              h('a', { class: 'chip', text: entry.fullName, attrs: { href, dir: 'ltr' } }),
            ),
          ];
    });
    replaceChildren(this.picks, ...chips);
    this.picks.hidden = chips.length === 0;
    this.picksIntro.hidden = chips.length === 0;
  }

  show(): void {
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
