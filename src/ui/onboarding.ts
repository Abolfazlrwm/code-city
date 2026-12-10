import type { StringKey } from '../i18n/en.ts';
import { t } from '../i18n/i18n.ts';
import type { KeyValueStorage } from '../github/cache.ts';
import { h, replaceChildren } from './dom.ts';

const DONE_KEY = 'codecity:onboarded';

export interface CoachStep {
  /** The control this step explains (null or hidden: the card sits centered). */
  readonly target: () => HTMLElement | null;
  readonly title: StringKey;
  readonly body: StringKey;
}

/** Has the visitor already finished or skipped the introduction? */
export function onboardingDone(storage: KeyValueStorage | null): boolean {
  try {
    return storage?.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}

function markDone(storage: KeyValueStorage | null): void {
  try {
    storage?.setItem(DONE_KEY, '1');
  } catch {
    // Not remembered: the introduction may show again next time.
  }
}

/**
 * A first-visit walkthrough: one small card at a time next to the control it
 * describes, which is outlined meanwhile. Non-modal: the city stays usable.
 * Escape or Skip ends it for good; it can be replayed from the help dialog.
 */
export class Onboarding {
  readonly element: HTMLElement;
  private readonly storage: KeyValueStorage | null;
  private steps: readonly CoachStep[] = [];
  private index = 0;
  private highlighted: HTMLElement | null = null;
  private readonly reposition = (): void => {
    this.place();
  };

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    this.element = h('section', {
      class: 'coach',
      attrs: { role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'coach-title' },
      on: {
        keydown: (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.finish();
          }
        },
      },
    });
    this.element.hidden = true;
  }

  get active(): boolean {
    return !this.element.hidden;
  }

  start(steps: readonly CoachStep[]): void {
    this.steps = steps;
    this.index = 0;
    this.element.hidden = false;
    window.addEventListener('resize', this.reposition);
    this.render(true);
  }

  /** Redraw the current step (after a language switch). */
  refresh(): void {
    if (this.active) this.render(false);
  }

  /** End the walkthrough and remember it. */
  finish(): void {
    if (!this.active) return;
    markDone(this.storage);
    this.stop();
  }

  /** Hide without remembering (another mode took over the screen). */
  stop(): void {
    this.element.hidden = true;
    this.highlight(null);
    window.removeEventListener('resize', this.reposition);
  }

  private go(delta: number): void {
    const next = this.index + delta;
    if (next >= this.steps.length) {
      this.finish();
      return;
    }
    this.index = Math.max(0, next);
    this.render(true);
  }

  private render(moveFocus: boolean): void {
    const step = this.steps[this.index];
    if (!step) {
      this.stop();
      return;
    }
    const last = this.index === this.steps.length - 1;
    const next = h('button', {
      class: 'button primary',
      text: t(last ? 'coach.done' : 'coach.next'),
      attrs: { type: 'button' },
      on: {
        click: () => {
          this.go(1);
        },
      },
    });
    replaceChildren(
      this.element,
      h(
        'p',
        { class: 'coach-count' },
        t('coach.step', { current: this.index + 1, total: this.steps.length }),
      ),
      h('h2', { class: 'coach-title', id: 'coach-title', text: t(step.title) }),
      h('p', { class: 'coach-body', text: t(step.body) }),
      h(
        'div',
        { class: 'coach-actions' },
        h('button', {
          class: 'button ghost',
          text: t('coach.skip'),
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.finish();
            },
          },
        }),
        this.index > 0
          ? h('button', {
              class: 'button',
              text: t('coach.back'),
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.go(-1);
                },
              },
            })
          : null,
        next,
      ),
    );
    const target = step.target();
    const shown = target && target.getClientRects().length > 0 ? target : null;
    // A control further down a scrolled panel comes into view first.
    shown?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.highlight(shown);
    this.place();
    if (moveFocus) next.focus({ preventScroll: true });
  }

  private highlight(target: HTMLElement | null): void {
    this.highlighted?.classList.remove('coach-target');
    this.highlighted = target;
    target?.classList.add('coach-target');
  }

  /** Beside the highlighted control when there is room, else centered low on the screen. */
  private place(): void {
    const card = this.element;
    const target = this.highlighted;
    const margin = 12;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    let left = (viewWidth - width) / 2;
    let top = viewHeight - height - 24;
    if (target) {
      const rect = target.getBoundingClientRect();
      const roomRight = viewWidth - rect.right;
      const roomLeft = rect.left;
      if (rect.width < viewWidth * 0.6 && Math.max(roomRight, roomLeft) >= width + margin * 2) {
        // Beside the control, on the side with more room.
        left = roomRight >= roomLeft ? rect.right + margin : rect.left - width - margin;
        top = rect.top + rect.height / 2 - height / 2;
      } else if (rect.bottom + height + margin < viewHeight) {
        top = rect.bottom + margin;
        left = rect.left + rect.width / 2 - width / 2;
      } else if (rect.top - height - margin > 0) {
        top = rect.top - height - margin;
        left = rect.left + rect.width / 2 - width / 2;
      }
    }
    card.style.left = `${String(Math.round(Math.min(Math.max(margin, left), viewWidth - width - margin)))}px`;
    card.style.top = `${String(Math.round(Math.min(Math.max(margin, top), viewHeight - height - margin)))}px`;
  }
}
