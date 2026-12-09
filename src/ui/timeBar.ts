import { formatDate, formatNumber, isolate, joinList, t, tn } from '../i18n/i18n.ts';
import { h, replaceChildren } from './dom.ts';

export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export interface TimeBarHandlers {
  readonly onSeek: (fraction: number) => void;
  readonly onTogglePlay: () => void;
  readonly onSpeed: (speed: Speed) => void;
  readonly onExit: () => void;
  /** Compare two sampled moments (indices), or stop comparing (null). */
  readonly onCompare?: (moments: { from: number; to: number } | null) => void;
  /** Play the before/after transition between two moments. */
  readonly onComparePlay?: (from: number, to: number) => void;
}

/** A sampled moment as the compare menus list it. */
export interface TimeMoment {
  readonly time: number;
  readonly message: string;
}

export interface ComparisonSummary {
  readonly added: number;
  readonly removed: number;
  readonly grew: number;
  readonly shrank: number;
  readonly linesBefore: number;
  readonly linesAfter: number;
}

/** Colours of the compare legend (kept in step with the city's change colours). */
export const CHANGE_LEGEND: readonly (readonly [
  key: 'added' | 'removed' | 'grew' | 'shrank' | 'same',
  color: string,
])[] = [
  ['added', '#5ad19a'],
  ['removed', '#ff6b6b'],
  ['grew', '#f0b34b'],
  ['shrank', '#5aa8f0'],
  ['same', '#3a434b'],
];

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
  private readonly handlers: TimeBarHandlers;
  private readonly compareButton: HTMLButtonElement;
  private readonly compareRow: HTMLElement;
  private readonly fromSelect: HTMLSelectElement;
  private readonly toSelect: HTMLSelectElement;
  private readonly compareSummary = h('p', {
    class: 'time-compare-summary',
    attrs: { 'aria-live': 'polite' },
  });
  private moments: readonly TimeMoment[] = [];
  private comparing = false;

  constructor(handlers: TimeBarHandlers) {
    this.handlers = handlers;
    const emit = (): void => {
      if (!this.comparing) return;
      this.handlers.onCompare?.({
        from: Number(this.fromSelect.value),
        to: Number(this.toSelect.value),
      });
    };
    this.fromSelect = h('select', {
      class: 'time-compare-select',
      i18nAttrs: { 'aria-label': 'time.compareFrom' },
      on: { change: emit },
    });
    this.toSelect = h('select', {
      class: 'time-compare-select',
      i18nAttrs: { 'aria-label': 'time.compareTo' },
      on: { change: emit },
    });
    this.compareButton = h('button', {
      class: 'toggle time-compare-toggle',
      i18n: 'time.compare',
      i18nAttrs: { title: 'time.compareTitle' },
      attrs: { type: 'button', 'aria-pressed': 'false', 'aria-controls': 'time-compare' },
      on: {
        click: () => {
          this.setComparing(!this.comparing);
        },
      },
    });
    this.compareRow = h(
      'div',
      { class: 'time-compare', id: 'time-compare' },
      h(
        'div',
        { class: 'time-compare-pick' },
        h('span', { i18n: 'time.compareFrom' }),
        this.fromSelect,
        h('span', { i18n: 'time.compareTo' }),
        this.toSelect,
        h('button', {
          class: 'button ghost',
          i18n: 'time.comparePlay',
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.handlers.onComparePlay?.(
                Number(this.fromSelect.value),
                Number(this.toSelect.value),
              );
            },
          },
        }),
      ),
      this.compareSummary,
      h(
        'ul',
        { class: 'time-compare-legend' },
        ...CHANGE_LEGEND.map(([key, color]) =>
          h(
            'li',
            {},
            h('i', { attrs: { style: `background:${color}`, 'aria-hidden': 'true' } }),
            h('span', { i18n: `time.change.${key}` }),
          ),
        ),
      ),
      h('p', { class: 'time-compare-note', i18n: 'time.compareNote' }),
    );
    this.compareRow.hidden = true;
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
        handlers.onCompare ? this.compareButton : null,
        h('button', {
          class: 'button ghost',
          i18n: 'time.exit',
          attrs: { type: 'button' },
          on: { click: handlers.onExit },
        }),
      ),
      this.slider,
      this.ticks,
      this.compareRow,
    );
    this.element.hidden = true;
  }

  /** The sampled moments the compare menus offer, oldest first. */
  setMoments(moments: readonly TimeMoment[]): void {
    this.moments = moments;
    this.fillMoments();
    this.fromSelect.value = '0';
    this.toSelect.value = String(Math.max(0, moments.length - 1));
    this.setComparing(false, false);
  }

  /** What the city shows while comparing (null clears it). */
  showComparison(summary: ComparisonSummary | null): void {
    this.compareSummary.textContent = summary
      ? t('time.compareSummary', {
          added: summary.added,
          removed: summary.removed,
          grew: summary.grew,
          shrank: summary.shrank,
          before: summary.linesBefore,
          after: summary.linesAfter,
        })
      : '';
  }

  private fillMoments(): void {
    const options = (): HTMLOptionElement[] =>
      this.moments.map((moment, index) =>
        h('option', {
          text: `${formatDate(moment.time)} · ${moment.message.slice(0, 48)}`,
          attrs: { value: index },
        }),
      );
    const from = this.fromSelect.value;
    const to = this.toSelect.value;
    replaceChildren(this.fromSelect, ...options());
    replaceChildren(this.toSelect, ...options());
    if (from !== '') this.fromSelect.value = from;
    if (to !== '') this.toSelect.value = to;
  }

  private setComparing(on: boolean, notify = true): void {
    this.comparing = on;
    this.compareButton.setAttribute('aria-pressed', on ? 'true' : 'false');
    this.compareRow.hidden = !on;
    if (!notify) return;
    if (on) {
      this.handlers.onCompare?.({
        from: Number(this.fromSelect.value),
        to: Number(this.toSelect.value),
      });
    } else {
      this.showComparison(null);
      this.handlers.onCompare?.(null);
    }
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
    this.fillMoments();
    if (this.comparing) {
      this.handlers.onCompare?.({
        from: Number(this.fromSelect.value),
        to: Number(this.toSelect.value),
      });
    }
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
