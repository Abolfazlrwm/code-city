import { t } from '../i18n/i18n.ts';
import { h, replaceChildren } from './dom.ts';
import type { FriendlyError } from './errorMessages.ts';

/** A way out of an error, as a link (e.g. to the gallery). */
export interface StatusLink {
  readonly label: string;
  readonly href: string;
}

/** Floating card for loading progress and errors (with hints). */
export class StatusCard {
  readonly element: HTMLElement;

  constructor() {
    this.element = h('section', {
      class: 'card status-card',
      attrs: { 'aria-live': 'polite', 'aria-busy': 'false' },
    });
    this.element.hidden = true;
  }

  showProgress(message: string): void {
    this.element.hidden = false;
    this.element.dataset.tone = 'progress';
    this.element.setAttribute('aria-busy', 'true');
    replaceChildren(
      this.element,
      h(
        'div',
        { class: 'progress-row' },
        h('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }),
        h('span', { text: message }),
      ),
    );
  }

  showError(error: FriendlyError, onRetry?: () => void, links: readonly StatusLink[] = []): void {
    this.element.hidden = false;
    this.element.dataset.tone = 'error';
    this.element.setAttribute('aria-busy', 'false');
    replaceChildren(
      this.element,
      h('h2', { class: 'card-title', text: error.title }),
      h('p', { class: 'card-text', text: error.body }),
      error.hints.length > 0
        ? h('ul', { class: 'hint-list' }, ...error.hints.map((hint) => h('li', { text: hint })))
        : null,
      onRetry || links.length > 0
        ? h(
            'div',
            { class: 'action-row' },
            onRetry
              ? h('button', {
                  class: 'button primary',
                  text: t('error.retry'),
                  attrs: { type: 'button' },
                  on: { click: onRetry },
                })
              : null,
            ...links.map((link, index) =>
              h('a', {
                class: onRetry || index > 0 ? 'button' : 'button primary',
                text: link.label,
                attrs: { href: link.href },
              }),
            ),
          )
        : null,
    );
  }

  hide(): void {
    this.element.hidden = true;
  }
}
