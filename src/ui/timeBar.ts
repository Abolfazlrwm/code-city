import { formatDate, formatNumber, isolate, joinList, t, tn } from '../i18n/i18n.ts';
import { h, replaceChildren } from './dom.ts';

export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export interface TimeBarHandlers {
  readonly onSeek: (fraction: number) => void;
  readonly onTogglePlay: () => void;
  readonly onSpeed: (speed: Speed) => void;
  readonly onExit: () => void;
}

export interface TimeBarState {
  readonly time: number;
  readonly fraction: number;
  readonly playing: boolean;
  readonly files: number;
  readonly commitMessage: string;
}

const SLIDER_STEPS = 1000;

/** Bottom bar for time travel: play/pause, speed, a history slider and labels. */
export class TimeBar {
  readonly element: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly playButton: HTMLButtonElement;
  private readonly dateLabel: HTMLElement;
  private readonly detailLabel: HTMLElement;
  private readonly ticks: HTMLDataListElement;
  private readonly speedButtons: HTMLButtonElement[];
  private last: TimeBarState | null = null;

  constructor(handlers: TimeBarHandlers) {
    this.playButton = h('button', {
      class: 'icon-button play-button',
      attrs: { type: 'button' },
      on: { click: handlers.onTogglePlay },
    });
    this.ticks = h('datalist', { id: 'time-ticks' });
    this.slider = h('input', {
      class: 'time-slider',
      attrs: {
        type: 'range',
        min: 0,
        max: SLIDER_STEPS,
        step: 1,
        value: 0,
        list: 'time-ticks',
      },
      i18nAttrs: { 'aria-label': 'time.slider' },
      on: {
        input: () => {
          handlers.onSeek(Number(this.slider.value) / SLIDER_STEPS);
        },
      },
    });
    this.speedButtons = SPEEDS.map((speed) =>
      h('button', {
        class: 'segment',
        dataset: { speed: String(speed) },
        attrs: { type: 'button', 'aria-pressed': String(speed === 1) },
        on: {
          click: () => {
            for (const button of this.speedButtons) {
              button.setAttribute('aria-pressed', String(button.dataset.speed === String(speed)));
            }
            handlers.onSpeed(speed);
          },
        },
      }),
    );
    this.labelSpeeds();
    this.dateLabel = h('span', { class: 'time-date' });
    this.detailLabel = h('span', { class: 'time-detail' });

    this.element = h(
      'section',
      { class: 'time-bar card', i18nAttrs: { 'aria-label': 'time.title' } },
      h(
        'div',
        { class: 'time-controls' },
        this.playButton,
        h(
          'div',
          {
            class: 'segmented',
            attrs: { role: 'group' },
            i18nAttrs: { 'aria-label': 'time.speed' },
          },
          ...this.speedButtons,
        ),
        h(
          'div',
          { class: 'time-labels', attrs: { 'aria-live': 'off' } },
          this.dateLabel,
          this.detailLabel,
        ),
        h('button', {
          class: 'button ghost',
          i18n: 'time.exit',
          attrs: { type: 'button' },
          on: { click: handlers.onExit },
        }),
      ),
      this.slider,
      this.ticks,
    );
    this.element.hidden = true;
  }

  /** Show tick marks at the sampled moments (fractions 0–1). */
  setTicks(fractions: readonly number[]): void {
    replaceChildren(
      this.ticks,
      ...fractions.map((fraction) =>
        h('option', { attrs: { value: Math.round(fraction * SLIDER_STEPS) } }),
      ),
    );
  }

  /** Redraw the labels in the current language. */
  refresh(): void {
    this.labelSpeeds();
    if (this.last) {
      this.update(this.last);
    }
  }

  private labelSpeeds(): void {
    for (const button of this.speedButtons) {
      button.textContent = `${formatNumber(Number(button.dataset.speed))}×`;
    }
  }

  update(state: TimeBarState): void {
    this.last = state;
    this.slider.value = String(Math.round(state.fraction * SLIDER_STEPS));
    this.slider.setAttribute('aria-valuetext', formatDate(state.time));
    this.playButton.textContent = state.playing ? '⏸' : '▶';
    this.playButton.setAttribute('aria-label', t(state.playing ? 'time.pause' : 'time.play'));
    this.playButton.title = t(state.playing ? 'time.pause' : 'time.play');
    this.dateLabel.textContent = formatDate(state.time);
    this.detailLabel.textContent = joinList([
      tn('summary.files', state.files),
      isolate(state.commitMessage),
    ]);
  }

  show(): void {
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
