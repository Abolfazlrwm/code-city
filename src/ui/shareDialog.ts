import type { SnippetFormat } from '../export/badge.ts';
import { embedSnippet, iframeSnippet } from '../export/badge.ts';
import { t } from '../i18n/i18n.ts';
import { h, icon, replaceChildren } from './dom.ts';

export interface ShareBadge {
  readonly svg: string;
  /** File name to commit next to the README (also used in the snippet). */
  readonly fileName: string;
  readonly alt: string;
}

export interface ShareContent {
  readonly repoTitle: string;
  /** The City Passport (or the comparison card). */
  readonly image: Blob;
  readonly imageName: string;
  readonly imageAlt: string;
  /** The live city. */
  readonly url: string;
  /** Null for comparisons: a badge describes one repository. */
  readonly badge: ShareBadge | null;
  /** The interactive city for other websites. */
  readonly embed: {
    /** The city in embed mode (`?embed`). */
    readonly url: string;
    /** The iframe's accessible title. */
    readonly title: string;
    /** Live data: every visitor's browser asks GitHub for it. */
    readonly live: boolean;
  };
}

export interface ShareActions {
  readonly screenshot: () => void;
  readonly video: () => void;
}

type EmbedImage = 'badge' | 'passport';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The share sheet: the City Passport, a link to the live city, a README
 * badge with ready-to-paste code, and the other exports.
 */
export class ShareDialog {
  readonly element: HTMLDialogElement;
  private readonly heading = h('h2', { class: 'dialog-title', id: 'share-title' });
  private readonly preview = h('img', { class: 'share-preview', attrs: { alt: '' } });
  private readonly download = h('a', { class: 'button primary' });
  private readonly copyImage: HTMLButtonElement;
  private readonly nativeShare: HTMLButtonElement;
  private readonly link = h('input', {
    class: 'text-input share-field',
    id: 'share-link',
    attrs: { type: 'text', readonly: true, dir: 'ltr', spellcheck: 'false' },
  });
  private readonly badgeSection = h('section', { class: 'share-section' });
  private readonly embedCode = h('textarea', {
    class: 'text-input share-code',
    id: 'share-embed',
    attrs: { readonly: true, rows: 3, dir: 'ltr', spellcheck: 'false' },
  });
  private readonly embedPreview = h('a', {
    class: 'button ghost',
    attrs: { target: '_blank', rel: 'noopener' },
  });
  private readonly embedLive = h('p', { class: 'dialog-text', i18n: 'share.embedLive' });
  private readonly status = h('p', { class: 'dialog-status', attrs: { role: 'status' } });
  private content: ShareContent | null = null;
  private actions: ShareActions | null = null;
  private urls: string[] = [];
  private format: SnippetFormat = 'markdown';
  private embed: EmbedImage = 'badge';

  constructor() {
    this.copyImage = h(
      'button',
      {
        class: 'button',
        attrs: { type: 'button' },
        on: {
          click: () => {
            void this.copyPicture();
          },
        },
      },
      icon('card', 15),
      h('span', { i18n: 'share.copyImage' }),
    );
    this.nativeShare = h(
      'button',
      {
        class: 'button',
        attrs: { type: 'button' },
        on: {
          click: () => {
            void this.shareNatively();
          },
        },
      },
      icon('share', 15),
      h('span', { i18n: 'share.native' }),
    );
    const body = h(
      'div',
      { class: 'dialog-body share-body' },
      h(
        'header',
        { class: 'share-head' },
        this.heading,
        h('p', { class: 'dialog-text', i18n: 'share.intro' }),
      ),
      h('figure', { class: 'share-figure' }, this.preview),
      h(
        'div',
        { class: 'action-row share-actions' },
        this.download,
        this.copyImage,
        this.nativeShare,
      ),
      h(
        'section',
        { class: 'share-section' },
        h(
          'h3',
          { class: 'card-subtitle' },
          h('label', { attrs: { for: 'share-link' }, i18n: 'share.link' }),
        ),
        h(
          'div',
          { class: 'share-inline' },
          this.link,
          h(
            'button',
            {
              class: 'button',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  void this.copy(this.link.value, this.link);
                },
              },
            },
            icon('link', 15),
            h('span', { i18n: 'share.copyLink' }),
          ),
        ),
      ),
      h(
        'section',
        { class: 'share-section' },
        h(
          'h3',
          { class: 'card-subtitle' },
          h('label', { attrs: { for: 'share-embed' }, i18n: 'share.embedSite' }),
        ),
        h('p', { class: 'dialog-text', i18n: 'share.embedSiteHint' }),
        this.embedLive,
        this.embedCode,
        h(
          'div',
          { class: 'action-row' },
          h(
            'button',
            {
              class: 'button',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  void this.copy(this.embedCode.value, this.embedCode);
                },
              },
            },
            icon('link', 15),
            h('span', { i18n: 'share.copyEmbed' }),
          ),
          this.embedPreview,
        ),
      ),
      this.badgeSection,
      h(
        'section',
        { class: 'share-section' },
        h('h3', { class: 'card-subtitle', i18n: 'share.more' }),
        h(
          'div',
          { class: 'action-row' },
          h(
            'button',
            {
              class: 'button',
              dataset: { command: 'screenshot' },
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.element.close();
                  this.actions?.screenshot();
                },
              },
            },
            icon('camera', 15),
            h('span', { i18n: 'share.screenshot' }),
          ),
          h(
            'button',
            {
              class: 'button',
              dataset: { command: 'video' },
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.element.close();
                  this.actions?.video();
                },
              },
            },
            icon('film', 15),
            h('span', { i18n: 'share.video' }),
          ),
        ),
      ),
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
      ),
    );
    this.element = h(
      'dialog',
      { class: 'dialog share-dialog', attrs: { 'aria-labelledby': 'share-title' } },
      body,
    );
    this.element.addEventListener('close', () => {
      this.release();
    });
  }

  open(content: ShareContent, actions: ShareActions): void {
    this.release();
    this.content = content;
    this.actions = actions;
    this.heading.textContent = t('share.title', { repo: content.repoTitle });
    const imageUrl = this.track(URL.createObjectURL(content.image));
    this.preview.src = imageUrl;
    this.preview.alt = content.imageAlt;
    this.download.href = imageUrl;
    this.download.download = content.imageName;
    replaceChildren(this.download, icon('arrow', 15), h('span', { text: t('share.downloadPng') }));
    this.copyImage.hidden = typeof ClipboardItem === 'undefined';
    this.nativeShare.hidden = !('share' in navigator);
    this.link.value = content.url;
    this.embedCode.value = iframeSnippet(content.embed.url, content.embed.title);
    this.embedPreview.href = content.embed.url;
    replaceChildren(
      this.embedPreview,
      icon('arrow', 15),
      h('span', { text: t('share.previewEmbed') }),
    );
    this.embedLive.hidden = !content.embed.live;
    this.status.textContent = '';
    this.renderBadge();
    if (!this.element.open) this.element.showModal();
  }

  private renderBadge(): void {
    const content = this.content;
    const badge = content?.badge ?? null;
    this.badgeSection.hidden = badge === null;
    if (!content || !badge) return;
    const badgeUrl = this.track(
      URL.createObjectURL(new Blob([badge.svg], { type: 'image/svg+xml' })),
    );
    const snippet = h('textarea', {
      class: 'text-input share-code',
      id: 'share-code',
      attrs: { readonly: true, rows: 3, dir: 'ltr', spellcheck: 'false' },
    });
    const update = (): void => {
      snippet.value =
        this.embed === 'badge'
          ? embedSnippet(this.format, badge.fileName, content.url, badge.alt)
          : embedSnippet(this.format, content.imageName, content.url, content.imageAlt, 600);
    };
    const segmented = <T extends string>(
      label: string,
      options: readonly (readonly [T, string])[],
      current: () => T,
      set: (value: T) => void,
    ): HTMLElement => {
      const group = h('div', { class: 'segmented', attrs: { role: 'group', 'aria-label': label } });
      const buttons = options.map(([value, text]) =>
        h('button', {
          class: 'segment',
          text,
          attrs: { type: 'button', 'aria-pressed': String(value === current()) },
          on: {
            click: () => {
              set(value);
              for (const [i, button] of buttons.entries()) {
                button.setAttribute('aria-pressed', String(options[i]?.[0] === value));
              }
              update();
            },
          },
        }),
      );
      group.append(...buttons);
      return group;
    };
    update();
    replaceChildren(
      this.badgeSection,
      h('h3', { class: 'card-subtitle', i18n: 'share.badge' }),
      h('p', { class: 'dialog-text', i18n: 'share.badgeHint' }),
      h('img', { class: 'share-badge', attrs: { src: badgeUrl, alt: badge.alt } }),
      h(
        'div',
        { class: 'share-options' },
        segmented(
          t('share.embed'),
          [
            ['badge', t('share.embedBadge')],
            ['passport', t('share.embedPassport')],
          ],
          () => this.embed,
          (value) => {
            this.embed = value;
          },
        ),
        segmented(
          t('share.format'),
          [
            ['markdown', 'Markdown'],
            ['html', 'HTML'],
          ],
          () => this.format,
          (value) => {
            this.format = value;
          },
        ),
      ),
      h('label', { class: 'visually-hidden', attrs: { for: 'share-code' }, i18n: 'share.code' }),
      snippet,
      h(
        'div',
        { class: 'action-row' },
        h(
          'button',
          {
            class: 'button',
            attrs: { type: 'button' },
            on: {
              click: () => {
                void this.copy(snippet.value, snippet);
              },
            },
          },
          h('span', { i18n: 'share.copyCode' }),
        ),
        h(
          'a',
          { class: 'button', attrs: { href: badgeUrl, download: badge.fileName } },
          h('span', { i18n: 'share.downloadBadge' }),
        ),
      ),
    );
  }

  private async copy(text: string, field: HTMLInputElement | HTMLTextAreaElement): Promise<void> {
    if (await copyText(text)) {
      this.say(t('share.copied'), 'ok');
      return;
    }
    field.focus();
    field.select();
    this.say(t('share.copyManual'), 'error');
  }

  private async copyPicture(): Promise<void> {
    const image = this.content?.image;
    if (!image) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ [image.type]: image })]);
      this.say(t('share.copied'), 'ok');
    } catch {
      this.say(t('card.copyFailed'), 'error');
    }
  }

  private async shareNatively(): Promise<void> {
    const content = this.content;
    if (!content) return;
    const file = new File([content.image], content.imageName, { type: content.image.type });
    const data: ShareData = { title: content.repoTitle, url: content.url };
    try {
      await navigator.share(
        navigator.canShare({ files: [file] }) ? { ...data, files: [file] } : data,
      );
    } catch {
      // Cancelled by the visitor, or refused by the browser: nothing to report.
    }
  }

  private say(message: string, tone: 'ok' | 'error'): void {
    this.status.textContent = message;
    this.status.dataset.tone = tone;
  }

  private track(url: string): string {
    this.urls.push(url);
    return url;
  }

  private release(): void {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
  }
}
