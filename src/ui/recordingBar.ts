import { formatNumber, t } from '../i18n/i18n.ts';
import { h } from './dom.ts';

/** Floating "● REC" pill with progress and a Stop button while a video records. */
export class RecordingBar {
  readonly element: HTMLElement;
  private readonly label: HTMLElement;
  private readonly progress: HTMLProgressElement;
  private onStop: (() => void) | null = null;

  constructor() {
    this.label = h('span', { class: 'rec-label' });
    this.progress = h('progress', { class: 'rec-progress', attrs: { max: 1, value: 0 } });
    this.element = h(
      'div',
      { class: 'recording-bar', attrs: { role: 'status', 'aria-live': 'polite' } },
      h('span', { class: 'rec-dot', attrs: { 'aria-hidden': 'true' } }),
      this.label,
      this.progress,
      h('button', {
        class: 'button ghost',
        text: t('video.stop'),
        attrs: { type: 'button' },
        on: {
          click: () => {
            this.onStop?.();
          },
        },
      }),
    );
    this.element.hidden = true;
  }

  show(onStop: () => void): void {
    this.onStop = onStop;
    this.update(0, 1);
    this.element.hidden = false;
  }

  update(fraction: number, seconds: number): void {
    this.progress.value = fraction;
    this.label.textContent = t('video.recording', {
      elapsed: formatNumber(fraction * seconds, { maximumFractionDigits: 0 }),
      total: seconds,
    });
  }

  hide(): void {
    this.element.hidden = true;
    this.onStop = null;
  }
}
