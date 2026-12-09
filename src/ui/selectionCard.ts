import { t } from '../i18n/i18n.ts';
import type { InfoRow } from './buildingInfo.ts';
import { h, replaceChildren } from './dom.ts';

export interface SelectionDetails {
  readonly title: string;
  readonly subtitle: string;
  readonly rows: readonly InfoRow[];
  readonly url: string | null;
}

/** Card with details about the selected building. */
export class SelectionCard {
  readonly element: HTMLElement;
  private onClose: (() => void) | null = null;

  constructor() {
    this.element = h('section', {
      class: 'card selection-card',
      attrs: { 'aria-live': 'polite' },
    });
    this.element.hidden = true;
  }

  show(details: SelectionDetails, onClose: () => void): void {
    this.onClose = onClose;
    replaceChildren(
      this.element,
      h(
        'div',
        { class: 'card-header' },
        h('h2', { class: 'card-title bidi', text: details.title, attrs: { dir: 'auto' } }),
        h('button', {
          class: 'icon-button',
          text: '✕',
          title: t('info.close'),
          attrs: { type: 'button', 'aria-label': t('info.close') },
          on: {
            click: () => {
              this.onClose?.();
            },
          },
        }),
      ),
      h('p', { class: 'card-path bidi', text: details.subtitle, attrs: { dir: 'auto' } }),
      h(
        'dl',
        { class: 'info-rows' },
        ...details.rows.flatMap((row) => [
          h('dt', { text: row.label }),
          h('dd', { class: 'bidi', text: row.value, attrs: { dir: 'auto' } }),
        ]),
      ),
      details.url
        ? h('a', {
            class: 'button',
            text: `${t('info.openOnGitHub')} ↗`,
            attrs: { href: details.url, target: '_blank', rel: 'noopener noreferrer' },
          })
        : null,
    );
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
    this.onClose = null;
  }
}
