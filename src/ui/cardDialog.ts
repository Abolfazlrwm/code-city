import { t } from '../i18n/i18n.ts';
import { h } from './dom.ts';

/** Preview of a generated image with Download and (where supported) Copy buttons. */
export class CardDialog {
  readonly element: HTMLDialogElement;
  private readonly image: HTMLImageElement;
  private readonly download: HTMLAnchorElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private blob: Blob | null = null;
  private url: string | null = null;

  constructor() {
    this.image = h('img', { class: 'card-preview', attrs: { alt: '' } });
    this.download = h('a', {
      class: 'button primary',
      text: t('card.download'),
      attrs: { href: '#' },
    });
    this.status = h('p', { class: 'dialog-status', attrs: { role: 'status' } });
    this.copyButton = h('button', {
      class: 'button',
      text: t('card.copy'),
      attrs: { type: 'button' },
      on: {
        click: () => {
          void this.copy();
        },
      },
    });
    this.copyButton.hidden = typeof ClipboardItem === 'undefined';
    this.element = h(
      'dialog',
      { class: 'dialog card-dialog', attrs: { 'aria-labelledby': 'card-title' } },
      h(
        'div',
        { class: 'dialog-body' },
        h('h2', { class: 'dialog-title', id: 'card-title', text: t('card.title') }),
        this.image,
        this.status,
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', {
            class: 'button ghost',
            text: t('info.close'),
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.element.close();
              },
            },
          }),
          this.copyButton,
          this.download,
        ),
      ),
    );
    this.element.addEventListener('close', () => {
      this.release();
    });
  }

  open(blob: Blob, fileName: string, alt: string): void {
    this.release();
    this.blob = blob;
    this.url = URL.createObjectURL(blob);
    this.image.src = this.url;
    this.image.alt = alt;
    this.download.href = this.url;
    this.download.download = fileName;
    this.status.textContent = '';
    this.element.showModal();
  }

  private async copy(): Promise<void> {
    if (!this.blob) {
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ [this.blob.type]: this.blob })]);
      this.status.textContent = t('card.copied');
      this.status.dataset.tone = 'ok';
    } catch {
      this.status.textContent = t('card.copyFailed');
      this.status.dataset.tone = 'error';
    }
  }

  private release(): void {
    if (this.url) {
      URL.revokeObjectURL(this.url);
    }
    this.url = null;
    this.blob = null;
  }
}
