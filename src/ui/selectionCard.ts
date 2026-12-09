import { t } from '../i18n/i18n.ts';
import type { InfoRow } from './buildingInfo.ts';
import { h, icon, replaceChildren } from './dom.ts';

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
        h(
          'button',
          {
            class: 'icon-button',
            title: t('info.close'),
            attrs: { type: 'button', 'aria-label': t('info.close') },
            on: {
              click: () => {
                this.onClose?.();
              },
            },
          },
          icon('close', 15),
        ),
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

/** A keyboard and screen-reader alternative to picking a box on the canvas. */
export interface FileChoice {
  label: string;
  inspect: () => void;
}
export class FileFinder {
  readonly element: HTMLDialogElement;
  private readonly query: HTMLInputElement;
  private readonly list: HTMLSelectElement;
  private readonly note: HTMLElement;
  private readonly go: HTMLButtonElement;
  private matches: FileChoice[] = [];
  private search: ((text: string, limit: number) => FileChoice[]) | null = null;

  constructor() {
    this.query = h('input', {
      class: 'text-input',
      id: 'file-query',
      attrs: { type: 'search', autocomplete: 'off', dir: 'auto' },
      i18nAttrs: { placeholder: 'find.placeholder' },
      on: {
        input: () => {
          this.update();
        },
        keydown: (e) => {
          if (e.key === 'ArrowDown' && this.matches.length) {
            e.preventDefault();
            this.list.focus();
          }
        },
      },
    });
    this.list = h('select', {
      class: 'file-matches',
      attrs: { size: 7, dir: 'ltr' },
      i18nAttrs: { 'aria-label': 'find.results' },
      on: {
        dblclick: () => {
          this.inspect();
        },
        keydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            this.inspect();
          }
        },
      },
    });
    this.note = h('p', { class: 'dialog-status', attrs: { role: 'status' } });
    this.go = h('button', {
      class: 'button primary',
      i18n: 'find.inspect',
      attrs: { type: 'submit' },
    });
    this.element = h(
      'dialog',
      { class: 'dialog file-dialog', attrs: { 'aria-labelledby': 'finder-title' } },
      h(
        'form',
        {
          class: 'dialog-body',
          on: {
            submit: (e) => {
              e.preventDefault();
              this.inspect();
            },
          },
        },
        h('h2', { class: 'dialog-title', id: 'finder-title', i18n: 'find.title' }),
        h('label', { attrs: { for: 'file-query' }, i18n: 'find.query' }),
        this.query,
        this.list,
        this.note,
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', {
            class: 'button',
            attrs: { type: 'button' },
            i18n: 'info.close',
            on: {
              click: () => {
                this.element.close();
              },
            },
          }),
          this.go,
        ),
      ),
    );
    this.element.addEventListener('close', () => {
      this.matches = [];
      this.search = null;
    });
  }

  open(search: (text: string, limit: number) => FileChoice[]): void {
    this.search = search;
    this.query.value = '';
    this.update();
    this.element.showModal();
    this.query.focus();
  }

  private update(): void {
    const limit = 40;
    this.matches = this.search?.(this.query.value.trim().toLowerCase(), limit) ?? [];
    this.list.replaceChildren(...this.matches.map((hit) => h('option', { text: hit.label })));
    this.list.selectedIndex = this.matches.length ? 0 : -1;
    this.go.disabled = !this.matches.length;
    this.note.textContent = this.matches.length
      ? t('find.count', { count: limit })
      : t('find.empty');
  }

  private inspect(): void {
    const match = this.matches[this.list.selectedIndex];
    if (!match) return;
    this.element.close();
    match.inspect();
  }
}
