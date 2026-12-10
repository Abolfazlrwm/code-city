import type { ScreeningRoom } from './screeningRoom.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, t, tn } from '../i18n/i18n.ts';
import { DEFAULT_QUERY, discover } from '../snapshot/discover.ts';
import type { GalleryEntry } from '../snapshot/gallery.ts';
import type { IconName } from './dom.ts';
import { h, icon, replaceChildren } from './dom.ts';
import { galleryHref } from './galleryPage.ts';

const LEGEND: readonly [IconName, StringKey, StringKey][] = [
  ['atlas', 'atlas.towers', 'atlas.lines'],
  ['network', 'atlas.streets', 'atlas.imports'],
  ['spark', 'atlas.activity', 'atlas.commits'],
];

const SHELF_SIZE = 6;

/** One path rather than dozens of nodes: actual file-height bins from the gallery index. */
function profile(entry: GalleryEntry): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const bars = entry.skyline;
  svg.setAttribute('viewBox', `0 0 ${String(Math.max(1, bars.length) * 4)} 24`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'survey-profile');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    bars.map(([h], i) => `M${String(i * 4)} 24v-${String(Math.round(h * 23))}h3V24z`).join(' '),
  );
  svg.append(path);
  return svg;
}

export interface LandingHandlers {
  readonly onScreening: (open: boolean) => void;
  /** The visitor submitted a repository (raw input). Return an error message to show, or null. */
  readonly onSubmit: (value: string) => string | null;
  /** Show this featured city behind the hero. */
  readonly onPreview: (entry: GalleryEntry) => void;
}

/**
 * The start screen: a hero over a live, slowly turning city. The repository
 * input is the main action; featured cities swap the background in place.
 */
export class WelcomeCard {
  readonly element: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly error: HTMLElement;
  private readonly shelf: HTMLElement;
  private readonly showing: HTMLElement;
  private readonly enter: HTMLAnchorElement;
  private readonly tour: HTMLAnchorElement;
  private readonly handlers: LandingHandlers;
  private readonly featured: HTMLElement;
  private readonly note: HTMLElement;
  private entries: readonly GalleryEntry[] = [];
  private chosen = -1;
  private readonly plate = h('div', { class: 'survey-plate', attrs: { hidden: true } });
  private theatre: ScreeningRoom | null = null;
  private loadingRoom = false;

  constructor(handlers: LandingHandlers) {
    this.handlers = handlers;
    this.input = h('input', {
      class: 'landing-input',
      id: 'landing-input',
      attrs: {
        type: 'text',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        dir: 'auto',
        enterkeyhint: 'go',
        'aria-describedby': 'landing-error',
      },
      i18nAttrs: { placeholder: 'form.placeholder' },
    });
    this.error = h('p', { id: 'landing-error', class: 'landing-error', attrs: { role: 'alert' } });
    this.input.addEventListener('input', () => {
      this.error.textContent = '';
      this.input.removeAttribute('aria-invalid');
    });
    this.shelf = h('div', {
      class: 'landing-shelf',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'landing.featured' },
    });
    this.showing = h('p', { class: 'landing-showing', attrs: { 'aria-live': 'polite' } });
    this.enter = h('a', { class: 'button landing-enter', attrs: { href: '#/gallery' } });
    this.tour = h(
      'a',
      { class: 'landing-link', attrs: { href: '#/gallery/pallets/flask/tour' } },
      icon('tour', 16),
      h('span', { i18n: 'landing.tour' }),
    );
    this.featured = h(
      'div',
      { class: 'landing-featured', attrs: { hidden: true } },
      h(
        'div',
        { class: 'landing-featured-head' },
        h('h3', { class: 'landing-featured-title', i18n: 'landing.featured' }),
        this.showing,
        this.enter,
      ),
      this.shelf,
    );
    this.note = h('p', { class: 'landing-note', i18n: 'landing.offline', attrs: { hidden: true } });
    const form = h(
      'form',
      {
        class: 'landing-form',
        attrs: { role: 'search' },
        on: {
          submit: (event) => {
            event.preventDefault();
            const message = this.handlers.onSubmit(this.input.value);
            this.error.textContent = message ?? '';
            this.input.setAttribute('aria-invalid', String(message !== null));
            if (message !== null) this.input.focus();
          },
        },
      },
      h('label', {
        class: 'visually-hidden',
        attrs: { for: 'landing-input' },
        i18n: 'landing.input',
      }),
      h(
        'span',
        { class: 'landing-input-mark', attrs: { 'aria-hidden': 'true' } },
        icon('search', 18),
      ),
      this.input,
      h(
        'button',
        { class: 'button primary landing-submit', attrs: { type: 'submit' } },
        h('span', { i18n: 'landing.build' }),
        icon('arrow', 16),
      ),
    );
    this.element = h(
      'section',
      { class: 'landing welcome-card', attrs: { 'aria-labelledby': 'welcome-title' } },
      h('div', { class: 'landing-scrim', attrs: { 'aria-hidden': 'true' } }),
      h(
        'div',
        { class: 'landing-content' },
        h('p', { class: 'landing-kicker', i18n: 'landing.kicker' }),
        h(
          'h2',
          { id: 'welcome-title', class: 'landing-title' },
          h('span', { i18n: 'landing.title.a' }),
          h('em', { i18n: 'landing.title.b' }),
        ),
        h('p', { class: 'landing-lede', i18n: 'landing.lede' }),
        form,
        this.error,
        h(
          'div',
          { class: 'landing-links' },
          h(
            'a',
            { class: 'landing-link', attrs: { href: '#/gallery' } },
            icon('gallery', 16),
            h('span', { i18n: 'landing.gallery' }),
          ),
          this.tour,
          h(
            'button',
            {
              class: 'landing-link film-open',
              attrs: { type: 'button', 'aria-haspopup': 'dialog' },
              on: {
                click: () => {
                  void this.openRoom();
                },
              },
            },
            icon('play', 15),
            h('span', { i18n: 'film.open' }),
          ),
        ),
        h(
          'dl',
          { class: 'landing-legend' },
          ...LEGEND.map(([glyph, title, meaning]) =>
            h(
              'div',
              {},
              h('dt', {}, icon(glyph, 15), h('span', { i18n: title })),
              h('dd', { i18n: meaning }),
            ),
          ),
        ),
      ),
      this.plate,
      this.featured,
      h(
        'footer',
        { class: 'landing-foot' },
        this.note,
        h(
          'p',
          { class: 'landing-credit' },
          h('span', { i18n: 'landing.credit' }),
          ' ',
          h('a', {
            text: 'Abolfazl Ranjbaran',
            attrs: {
              href: 'https://github.com/Abolfazlrwm',
              rel: 'author noopener',
              target: '_blank',
            },
          }),
          ' · ',
          h('a', {
            i18n: 'landing.source',
            attrs: {
              href: 'https://github.com/Abolfazlrwm/code-city',
              rel: 'noopener',
              target: '_blank',
            },
          }),
        ),
      ),
    );
    this.element.hidden = true;
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  /** The city shown behind the hero, if any. */
  get current(): GalleryEntry | null {
    return this.entries[this.chosen] ?? null;
  }

  setGallery(all: readonly GalleryEntry[], preferred = 'redis__redis'): void {
    const slug = this.current?.slug ?? preferred;
    // Six cities fit the shelf: the curated picks first, then the best known.
    const entries = discover(all, DEFAULT_QUERY).slice(0, SHELF_SIZE);
    this.entries = entries;
    this.featured.hidden = entries.length === 0;
    this.note.hidden = entries.length === 0;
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
            class: 'landing-city',
            dataset: { slug: entry.slug },
            attrs: {
              type: 'button',
              'aria-pressed': String(i === this.chosen),
              // The visible name is the accessible name; the action is the tooltip.
              title: t('landing.preview', { repo: entry.fullName }),
            },
            on: {
              click: () => {
                this.choose(i, true);
              },
            },
          },
          h('span', {
            class: 'survey-seq',
            text: String(i + 1).padStart(2, '0'),
            attrs: { dir: 'ltr', 'aria-hidden': 'true' },
          }),
          profile(entry),
          h('bdi', { class: 'landing-city-name', attrs: { dir: 'ltr' }, text: entry.fullName }),
          h('span', {
            class: 'landing-city-meta',
            text: tn('summary.files', entry.files, {
              count: formatNumber(entry.files, { notation: 'compact', maximumFractionDigits: 1 }),
            }),
          }),
        );
        button.style.setProperty('--ink', entry.languages[0]?.color ?? '#81dcc6');
        return button;
      }),
    );
    this.choose(this.chosen, false);
  }

  private choose(index: number, preview: boolean): void {
    const entry = this.entries[index];
    this.chosen = index;
    for (const [i, button] of Array.from(this.shelf.children).entries()) {
      button.setAttribute('aria-pressed', String(i === index));
    }
    this.plate.hidden = !entry;
    if (entry) {
      const date = Date.parse(entry.snapshotDate);
      replaceChildren(
        this.plate,
        h('span', { class: 'atlas-eyebrow', i18n: 'landing.plate' }),
        h('bdi', { text: entry.fullName, attrs: { dir: 'ltr' } }),
        h('span', {
          text: [
            Number.isFinite(date) ? formatDate(date) : '',
            t('landing.roads', { count: formatNumber(entry.roads) }),
          ]
            .filter(Boolean)
            .join(' · '),
        }),
      );
    }
    this.enter.hidden = !entry;
    this.tour.href = '#/gallery/pallets/flask/tour';
    if (!entry) {
      this.showing.textContent = '';
      return;
    }
    const href = galleryHref(entry) ?? '#/gallery';
    replaceChildren(
      this.enter,
      h('span', { text: t('landing.enter', { repo: entry.fullName }) }),
      icon('arrow', 15),
    );
    this.enter.href = href;
    this.tour.href = `${href}/tour`;
    replaceChildren(
      this.showing,
      h('span', { text: t('landing.showing') }),
      ' ',
      h('bdi', { attrs: { dir: 'ltr' }, text: entry.fullName }),
    );
    if (preview) this.handlers.onPreview(entry);
  }

  private async openRoom(): Promise<void> {
    if (this.loadingRoom) return;
    this.loadingRoom = true;
    try {
      const { ScreeningRoom } = await import('./screeningRoom.ts');
      if (!this.visible) return;
      this.theatre ??= new ScreeningRoom((open) => {
        this.handlers.onScreening(open);
        // WebKit does not always focus a clicked button before opening a modal.
        if (!open && this.visible)
          this.element
            .querySelector<HTMLButtonElement>('.film-open')
            ?.focus({ preventScroll: true });
      });
      this.theatre.open();
    } catch {
      this.error.textContent = t('error.download.body');
    } finally {
      this.loadingRoom = false;
    }
  }

  show(): void {
    this.element.hidden = false;
  }

  hide(): void {
    this.theatre?.close();
    this.element.hidden = true;
  }
}
