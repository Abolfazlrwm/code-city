import { t } from '../i18n/i18n.ts';
import { h } from './dom.ts';

/** Preview of a generated image or video with Download and (for images) Copy buttons. */
export class CardDialog {
  readonly element: HTMLDialogElement;
  private readonly title: HTMLElement;
  private readonly image: HTMLImageElement;
  private readonly video: HTMLVideoElement;
  private readonly download: HTMLAnchorElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private blob: Blob | null = null;
  private url: string | null = null;

  constructor() {
    this.title = h('h2', { class: 'dialog-title', id: 'card-title' });
    this.image = h('img', { class: 'card-preview', attrs: { alt: '' } });
    this.video = h('video', {
      class: 'card-preview',
      attrs: { controls: true, loop: true, muted: true, playsinline: true },
    });
    this.download = h('a', { class: 'button primary', attrs: { href: '#' } });
    this.status = h('p', { class: 'dialog-status', attrs: { role: 'status' } });
    this.copyButton = h('button', {
      class: 'button',
      i18n: 'card.copy',
      attrs: { type: 'button' },
      on: {
        click: () => {
          void this.copy();
        },
      },
    });
    this.element = h(
      'dialog',
      { class: 'dialog card-dialog', attrs: { 'aria-labelledby': 'card-title' } },
      h(
        'div',
        { class: 'dialog-body' },
        this.title,
        this.image,
        this.video,
        this.status,
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', {
            class: 'button ghost',
            i18n: 'info.close',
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
      this.video.pause();
      this.release();
    });
  }

  /** Show a PNG with Download and Copy. */
  openImage(blob: Blob, fileName: string, alt: string, title = t('card.title')): void {
    this.prepare(blob, fileName, title, t('card.download'));
    this.image.src = this.url ?? '';
    this.image.alt = alt;
    this.image.hidden = false;
    this.video.hidden = true;
    this.copyButton.hidden = typeof ClipboardItem === 'undefined';
    this.element.showModal();
  }

  /** Show a recorded video with Download. */
  openVideo(blob: Blob, fileName: string, extension: string): void {
    this.prepare(
      blob,
      fileName,
      t('video.title'),
      t('video.download', { format: extension.toUpperCase() }),
    );
    this.video.src = this.url ?? '';
    this.video.hidden = false;
    this.image.hidden = true;
    this.copyButton.hidden = true;
    this.element.showModal();
    void this.video.play().catch(() => undefined);
  }

  private prepare(blob: Blob, fileName: string, title: string, downloadLabel: string): void {
    this.release();
    this.blob = blob;
    this.url = URL.createObjectURL(blob);
    this.title.textContent = title;
    this.download.textContent = downloadLabel;
    this.download.href = this.url;
    this.download.download = fileName;
    this.status.textContent = '';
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
