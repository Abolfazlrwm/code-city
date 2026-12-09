import type { StringKey } from '../i18n/en.ts';
import { formatNumber, t } from '../i18n/i18n.ts';
import type { Landmark, LandmarkFact } from '../model/awards.ts';
import { h, icon, replaceChildren } from './dom.ts';

const TITLES: Record<LandmarkFact['kind'], StringKey> = {
  tower: 'award.tallest',
  crossroads: 'award.crossroads',
  hotspot: 'award.fire',
  active: 'award.lively',
  district: 'award.district',
};

function evidence(fact: LandmarkFact): string {
  const key =
    fact.kind === 'tower' && fact.estimated ? 'tour.estimate' : (`tour.${fact.kind}` as const);
  return t(key, { count: fact.count });
}

export interface TourControls {
  step: (direction: -1 | 1) => void;
  playPause: () => void;
  exit: () => void;
}

/** A compact field note over the map. Keep the actual buttons in place when
 * changing stops so keyboard focus does not disappear during a tour. */
export class TourPanel {
  readonly element: HTMLElement;
  private readonly copy = h('div', {
    class: 'tour-copy',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  private readonly meter = h('div', { class: 'tour-meter', attrs: { 'aria-hidden': 'true' } });
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly play: HTMLButtonElement;
  private readonly exit: HTMLButtonElement;

  constructor(controls: TourControls) {
    const stepButton = (direction: -1 | 1) => {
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
      attrs: { type: 'button' },
      on: { click: controls.playPause },
    });
    this.exit = h('button', {
      class: 'button ghost',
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
      this.meter,
      this.copy,
      h('div', { class: 'tour-nav' }, this.prev, this.play, this.next, this.exit),
    );
    this.element.hidden = true;
  }

  show(repo: string, landmark: Landmark, index: number, count: number, playing: boolean): void {
    const opening = this.element.hidden;
    const title = TITLES[landmark.facts[0]?.kind ?? 'district'];
    replaceChildren(
      this.copy,
      h(
        'div',
        { class: 'tour-meta' },
        icon('tour'),
        h('span', { text: t('tour.stop', { current: index + 1, total: count }) }),
        h('bdi', { attrs: { dir: 'ltr' }, text: repo }),
      ),
      h('h2', { class: 'tour-title', text: t(title) }),
      h('p', {
        class: 'tour-path',
        attrs: { dir: 'auto' },
        text: landmark.target === 'district' ? `${landmark.path}/` : landmark.path,
      }),
      h(
        'ul',
        { class: 'tour-facts' },
        ...landmark.facts.map((fact) => h('li', { text: evidence(fact) })),
      ),
    );
    replaceChildren(
      this.meter,
      ...Array.from({ length: count }, (_, i) =>
        h('span', {
          dataset: { state: i === index ? 'current' : i < index ? 'past' : 'next' },
          text: formatNumber(i + 1),
        }),
      ),
    );
    this.prev.disabled = index === 0;
    this.next.disabled = index === count - 1;
    this.play.disabled = count < 2;
    this.play.textContent = t(playing ? 'tour.pause' : 'tour.auto');
    this.play.setAttribute('aria-pressed', String(playing));
    this.element.hidden = false;
    if (opening) this.element.focus({ preventScroll: true });
  }

  hide(): void {
    this.element.hidden = true;
  }
}
