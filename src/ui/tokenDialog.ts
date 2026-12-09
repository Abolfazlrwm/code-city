import { t } from '../i18n/i18n.ts';
import { h, icon } from './dom.ts';

export interface TokenDialogOptions {
  /** Validate and start using the token. Reject to show an error in the dialog. */
  onSubmit: (token: string) => Promise<void>;
  onClear: () => void;
  hasToken: () => boolean;
}

/**
 * Modal for an optional personal access token. The value only ever lives in
 * the client's memory: the input is cleared right after use and nothing is
 * written to storage, the URL or the console.
 */
export class TokenDialog {
  readonly element: HTMLDialogElement;
  private readonly input: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly clearButton: HTMLButtonElement;
  private readonly options: TokenDialogOptions;

  constructor(options: TokenDialogOptions) {
    this.options = options;
    this.input = h('input', {
      class: 'text-input',
      id: 'token-input',
      attrs: {
        type: 'password',
        autocomplete: 'off',
        spellcheck: 'false',
        dir: 'ltr',
      },
      i18nAttrs: { placeholder: 'token.placeholder' },
    });
    this.status = h('p', { class: 'dialog-status', attrs: { role: 'status' } });
    this.clearButton = h('button', {
      class: 'button ghost',
      i18n: 'token.clear',
      attrs: { type: 'button' },
      on: {
        click: () => {
          this.options.onClear();
          this.refreshStatus();
        },
      },
    });

    const form = h(
      'form',
      {
        class: 'dialog-body',
        attrs: { method: 'dialog' },
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.submit();
          },
        },
      },
      h('h2', { class: 'dialog-title', id: 'token-title', i18n: 'token.title' }),
      h('p', { class: 'dialog-text', i18n: 'token.explain' }),
      h('label', {
        class: 'visually-hidden',
        i18n: 'token.title',
        attrs: { for: 'token-input' },
      }),
      this.input,
      this.status,
      h(
        'div',
        { class: 'dialog-actions' },
        this.clearButton,
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'info.close', 'aria-label': 'info.close' },
            on: {
              click: () => {
                this.close();
              },
            },
          },
          icon('close'),
        ),
        h('button', { class: 'button primary', i18n: 'token.save', attrs: { type: 'submit' } }),
      ),
    );
    this.element = h(
      'dialog',
      { class: 'dialog', attrs: { 'aria-labelledby': 'token-title' } },
      form,
    );
  }

  open(): void {
    this.refreshStatus();
    this.element.showModal();
    this.input.focus();
  }

  close(): void {
    this.input.value = '';
    this.element.close();
  }

  private async submit(): Promise<void> {
    const token = this.input.value.trim();
    this.input.value = '';
    if (token === '') {
      return;
    }
    try {
      await this.options.onSubmit(token);
      this.close();
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : String(error);
      this.status.dataset.tone = 'error';
    }
  }

  private refreshStatus(): void {
    const active = this.options.hasToken();
    this.status.textContent = t(active ? 'token.active' : 'token.none');
    this.status.dataset.tone = active ? 'ok' : 'muted';
    this.clearButton.hidden = !active;
  }
}
