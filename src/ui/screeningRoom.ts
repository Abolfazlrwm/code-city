import type { StringKey } from '../i18n/en.ts';
import { t } from '../i18n/i18n.ts';
import { h, icon, replaceChildren } from './dom.ts';
import './screeningRoom.css';

const films = ['orbit', 'walk', 'history'] as const;
type Film = (typeof films)[number];
const media = `${import.meta.env.BASE_URL}media/atlas/`;

/** A still-first, opt-in player. Unmount sources on every chapter change and close. */
export class ScreeningRoom {
  private readonly stage = h('div', { class: 'film-frame' });
  private readonly controls = h('div', {
    class: 'film-index',
    attrs: { role: 'group' },
    i18nAttrs: { 'aria-label': 'film.choices' },
  });
  private readonly title = h('h3', { id: 'film-name' });
  private readonly description = h('p', { id: 'film-caption' });
  private readonly status = h('p', { class: 'film-status', attrs: { role: 'status' } });
  private readonly dialog: HTMLDialogElement;
  private video: HTMLVideoElement | null = null;
  private film: Film = 'orbit';

  constructor(onOpen: (open: boolean) => void) {
    this.dialog = h(
      'dialog',
      {
        class: 'film-room',
        attrs: { 'aria-labelledby': 'film-title' },
        on: {
          close: () => {
            this.stop();
            onOpen(false);
          },
        },
      },
      h(
        'header',
        { class: 'film-head' },
        h(
          'div',
          {},
          h('p', { class: 'atlas-eyebrow', i18n: 'film.eyebrow' }),
          h('h2', { id: 'film-title', i18n: 'film.title' }),
        ),
        h(
          'button',
          {
            class: 'button ghost film-close',
            i18nAttrs: { 'aria-label': 'film.close' },
            on: {
              click: () => {
                this.close();
              },
            },
          },
          icon('close'),
        ),
      ),
      this.stage,
      this.controls,
      h(
        'section',
        { class: 'film-notes', attrs: { 'aria-labelledby': 'film-name' } },
        this.title,
        this.description,
        this.status,
        h(
          'a',
          {
            class: 'landing-link',
            attrs: { href: '#/gallery/vitejs/vite' },
            on: {
              click: () => {
                this.close();
              },
            },
          },
          h('span', { i18n: 'film.city' }),
          icon('arrow', 15),
        ),
      ),
    );
    document.body.append(this.dialog);
    this.onOpen = onOpen;
  }
  private readonly onOpen: (open: boolean) => void;

  open(): void {
    if (this.dialog.open) return;
    replaceChildren(
      this.controls,
      ...films.map((film, index) =>
        h(
          'button',
          {
            class: 'film-chapter',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.select(film);
              },
            },
          },
          h('span', {
            class: 'film-seq',
            text: String(index + 1).padStart(2, '0'),
            attrs: { 'aria-hidden': 'true' },
          }),
          h('span', { i18n: `film.${film}` }),
        ),
      ),
    );
    this.select('orbit');
    this.dialog.showModal();
    this.onOpen(true);
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  private stop(): void {
    if (this.video) {
      const video = this.video;
      this.video = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    this.stage.replaceChildren();
  }

  private select(film: Film): void {
    this.stop();
    this.film = film;
    this.status.textContent = '';
    for (const [i, button] of Array.from(this.controls.children).entries()) {
      button.setAttribute('aria-pressed', String(films[i] === film));
    }
    this.title.textContent = t(`film.${film}`);
    this.description.textContent = t(`film.${film}.body` as StringKey);
    this.stage.append(
      h('img', {
        attrs: {
          src: `${media}${film}-still.webp`,
          alt: t(`film.${film}`),
          width: 1280,
          height: 720,
        },
      }),
      h(
        'button',
        {
          class: 'button film-play',
          on: {
            click: () => {
              this.play();
            },
          },
        },
        icon('play', 16),
        h('span', { i18n: 'film.play' }),
      ),
    );
  }

  private play(): void {
    this.status.textContent = '';
    if (this.film === 'history') {
      const image = h('img', {
        attrs: {
          src: `${media}history.webp`,
          alt: t('film.history.body'),
          width: 960,
          height: 540,
        },
        on: {
          error: () => {
            this.failed();
          },
        },
      });
      const stop = h(
        'button',
        {
          class: 'button film-play',
          on: {
            click: () => {
              this.select('history');
              this.stage.querySelector('button')?.focus();
            },
          },
        },
        icon('pause', 16),
        h('span', { i18n: 'film.stop' }),
      );
      replaceChildren(this.stage, image, stop);
      stop.focus();
      return;
    }
    const video = h('video', {
      attrs: {
        controls: true,
        playsinline: true,
        preload: 'none',
        width: 1280,
        height: 720,
        'aria-label': t(`film.${this.film}`),
        'aria-describedby': 'film-caption',
      },
    });
    this.video = video;
    const failed = () => {
      if (this.video === video) this.failed();
    };
    video.addEventListener('error', failed, { once: true });
    video.src = `${media}${this.film}.mp4`;
    replaceChildren(this.stage, video);
    video.focus();
    void video.play().catch(failed);
  }

  private failed(): void {
    this.select(this.film);
    this.status.textContent = t('film.error');
    this.stage.querySelector('button')?.focus();
  }
}
