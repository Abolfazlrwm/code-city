import type { RepoRef } from '../github/repoRef.ts';
import { parseRepoInput } from '../github/repoRef.ts';
import { t } from '../i18n/i18n.ts';
import { h, icon } from './dom.ts';

/** Asks for a second repository to stand next to the current city. */
export class CompareDialog {
  readonly element: HTMLDialogElement;
  private readonly input: HTMLInputElement;
  private readonly status: HTMLElement;
  private onPick: ((repo: RepoRef) => void) | null = null;

  constructor() {
    this.input = h('input', {
      class: 'text-input',
      id: 'compare-input',
      attrs: {
        type: 'text',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        dir: 'ltr',
      },
      i18nAttrs: { placeholder: 'compare.placeholder' },
    });
    this.status = h('p', { class: 'dialog-status', attrs: { role: 'status' } });
    const form = h(
      'form',
      {
        class: 'dialog-body',
        on: {
          submit: (event) => {
            event.preventDefault();
            this.submit();
          },
        },
      },
      h('h2', { class: 'dialog-title', id: 'compare-title', i18n: 'compare.title' }),
      h('label', {
        class: 'visually-hidden',
        i18n: 'compare.title',
        attrs: { for: 'compare-input' },
      }),
      this.input,
      this.status,
      h(
        'div',
        { class: 'dialog-actions' },
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'info.close', 'aria-label': 'info.close' },
            on: {
              click: () => {
                this.element.close();
              },
            },
          },
          icon('close'),
        ),
        h('button', {
          class: 'button primary',
          i18n: 'compare.submit',
          attrs: { type: 'submit' },
        }),
      ),
    );
    this.element = h(
      'dialog',
      { class: 'dialog', attrs: { 'aria-labelledby': 'compare-title' } },
      form,
    );
  }

  open(onPick: (repo: RepoRef) => void): void {
    this.onPick = onPick;
    this.status.textContent = '';
    this.input.value = '';
    this.element.showModal();
    this.input.focus();
  }

  private submit(): void {
    const repo = parseRepoInput(this.input.value);
    if (!repo) {
      this.status.textContent = t('form.invalid');
      this.status.dataset.tone = 'error';
      return;
    }
    this.element.close();
    this.onPick?.(repo);
  }
}
