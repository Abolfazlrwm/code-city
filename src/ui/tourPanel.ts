import { formatNumber, t } from '../i18n/i18n.ts';
import { h, icon, replaceChildren } from './dom.ts';
import type { Narration } from './tourNarration.ts';

export interface TourControls {
  step: (direction: -1 | 1) => void;
  playPause: () => void;
  exit: () => void;
  /** Jump to a stop from the timeline. */
  jump: (index: number) => void;
}

export interface TourView {
  readonly repo: string;
  readonly narration: Narration;
  readonly index: number;
  /** One short label per stop, for the timeline. */
  readonly labels: readonly string[];
  readonly playing: boolean;
  /** How long autoplay stays at this stop (milliseconds). */
  readonly dwell: number;
}

/**
 * The guide's card over the map: what this stop is, the evidence, why it
 * matters, and a timeline of the route. Buttons stay in place between stops
 * so keyboard focus never disappears mid-tour.
 */
export class TourPanel {
  readonly element: HTMLElement;
  private readonly controls: TourControls;
  private readonly copy = h('div', {
    class: 'tour-copy',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  private readonly timeline = h('ol', { class: 'tour-timeline' });
  private marks: HTMLButtonElement[] = [];
  private markLabels: readonly string[] = [];
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly play: HTMLButtonElement;
  private readonly exit: HTMLButtonElement;

  constructor(controls: TourControls) {
    this.controls = controls;
    const stepButton = (direction: -1 | 1): HTMLButtonElement => {
      const key = direction < 0 ? 'tour.previous' : 'tour.next';
      return h(
        'button',
        {
          class: 'button tour-step',
          dataset: { command: direction < 0 ? 'prev' : 'next' },
          attrs: { type: 'button' },
          i18nAttrs: { 'aria-label': key, title: key },
          on: {
            click: () => {
              controls.step(direction);
            },
          },
        },
        icon(direction < 0 ? 'prev' : 'next'),
      );
    };
    this.prev = stepButton(-1);
    this.next = stepButton(1);
    this.play = h('button', {
      class: 'button tour-play',
      dataset: { command: 'play' },
      attrs: { type: 'button' },
      on: { click: controls.playPause },
    });
    this.exit = h('button', {
      class: 'button ghost tour-exit',
      attrs: { type: 'button' },
      i18n: 'tour.exit',
      on: { click: controls.exit },
    });
    this.element = h(
      'section',
      {
        class: 'tour-panel',
        attrs: { tabindex: -1 },
        i18nAttrs: { 'aria-label': 'tour.button' },
      },
      this.copy,
      h('div', { class: 'tour-nav' }, this.prev, this.play, this.next, this.exit),
      h('nav', { class: 'tour-route', i18nAttrs: { 'aria-label': 'tour.route' } }, this.timeline),
    );
    this.element.hidden = true;
  }

  show(view: TourView): void {
    const opening = this.element.hidden;
    const { narration, index } = view;
    const count = view.labels.length;
    replaceChildren(
      this.copy,
      h(
        'div',
        { class: 'tour-meta' },
        icon('tour'),
        h('span', { text: t('tour.button') }),
        h('bdi', { attrs: { dir: 'ltr' }, text: view.repo }),
        h('span', {
          class: 'tour-count',
          text: t('tour.stop', { current: index + 1, total: count }),
        }),
      ),
      h('h2', { class: 'tour-title', text: narration.title }),
      narration.place === null
        ? null
        : h(
            'p',
            { class: 'tour-path' },
            h('bdi', { attrs: { dir: 'ltr' }, text: narration.place }),
          ),
      h('p', { class: 'tour-narration', text: narration.story }),
      h(
        'p',
        { class: 'tour-why' },
        h('strong', { text: t('tour.whyLabel') }),
        h('span', { text: narration.why }),
      ),
    );
    this.syncTimeline(view);
    this.prev.disabled = index === 0;
    this.next.disabled = index === count - 1;
    this.play.disabled = count < 2;
    replaceChildren(
      this.play,
      icon(view.playing ? 'pause' : 'play', 15),
      h('span', {
        text: t(view.playing ? 'tour.pause' : index === count - 1 ? 'tour.replay' : 'tour.auto'),
      }),
    );
    this.play.setAttribute('aria-pressed', String(view.playing));
    this.element.dataset.playing = String(view.playing);
    this.element.style.setProperty('--dwell', `${String(view.dwell)}ms`);
    this.element.hidden = false;
    if (opening) this.element.focus({ preventScroll: true });
  }

  hide(): void {
    this.element.hidden = true;
  }

  /** Rebuild the marks only when the route changes; restart the progress fill per stop. */
  private syncTimeline(view: TourView): void {
    const count = view.labels.length;
    const same =
      this.markLabels.length === count && this.markLabels.every((l, i) => l === view.labels[i]);
    if (!same) {
      this.markLabels = view.labels;
      this.marks = view.labels.map((label, i) =>
        h(
          'button',
          {
            class: 'tour-mark',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.controls.jump(i);
              },
            },
          },
          h('span', { class: 'tour-mark-label' }, formatNumber(i + 1), ' ', label),
        ),
      );
      replaceChildren(this.timeline, ...this.marks.map((mark) => h('li', {}, mark)));
    }
    this.marks.forEach((mark, i) => {
      const state = i === view.index ? 'current' : i < view.index ? 'past' : 'next';
      mark.dataset.state = state;
      // The visible "3 Tower" names the button; the list gives its position.
      mark.title = t('tour.goto', { current: i + 1, total: count, label: view.labels[i] ?? '' });
      if (state === 'current') mark.setAttribute('aria-current', 'step');
      else mark.removeAttribute('aria-current');
      // A fresh element restarts the dwell animation.
      mark.querySelector('.tour-mark-fill')?.remove();
      mark.prepend(h('i', { class: 'tour-mark-fill', attrs: { 'aria-hidden': 'true' } }));
    });
  }
}
