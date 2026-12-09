import type { RepoData } from '../app/loadRepository.ts';
import { formatNumber, t, tn } from '../i18n/i18n.ts';
import { languageByName } from '../model/languages.ts';
import { h, replaceChildren } from './dom.ts';
import type { FriendlyError } from './errorMessages.ts';

/** Floating card for progress, errors (with hints) and the repository summary. */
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

  showError(error: FriendlyError, onRetry?: () => void): void {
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
      onRetry
        ? h('button', {
            class: 'button primary',
            text: t('error.retry'),
            attrs: { type: 'button' },
            on: { click: onRetry },
          })
        : null,
    );
  }

  showSummary(data: RepoData, notes: readonly string[]): void {
    this.element.hidden = false;
    this.element.dataset.tone = 'summary';
    this.element.setAttribute('aria-busy', 'false');
    const languageEntries = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
    const totalBytes = languageEntries.reduce((sum, [, bytes]) => sum + bytes, 0) || 1;
    const top = languageEntries.slice(0, 6);

    replaceChildren(
      this.element,
      h(
        'h2',
        { class: 'card-title' },
        h('a', {
          text: data.info.fullName,
          attrs: { href: data.info.htmlUrl, target: '_blank', rel: 'noopener noreferrer' },
        }),
      ),
      data.info.description ? h('p', { class: 'card-text', text: data.info.description }) : null,
      h(
        'p',
        { class: 'card-stats' },
        tn('summary.files', data.tree.files.length),
        ' · ',
        tn('summary.languages', languageEntries.length),
        ' · ',
        tn('summary.stars', data.info.stars),
      ),
      top.length > 0
        ? h(
            'div',
            { class: 'language-bar', attrs: { role: 'img', 'aria-label': 'Language breakdown' } },
            ...top.map(([name, bytes]) =>
              h('span', {
                class: 'language-segment',
                title: `${name} ${formatNumber(bytes / totalBytes, { style: 'percent' })}`,
                attrs: {
                  style: `flex-grow:${bytes};background:${languageByName(name)?.color ?? '#8b949e'}`,
                },
              }),
            ),
          )
        : null,
      top.length > 0
        ? h(
            'ul',
            { class: 'language-legend' },
            ...top.map(([name, bytes]) =>
              h(
                'li',
                {},
                h('span', {
                  class: 'swatch',
                  attrs: { style: `background:${languageByName(name)?.color ?? '#8b949e'}` },
                }),
                `${name} ${formatNumber(bytes / totalBytes, {
                  style: 'percent',
                  maximumFractionDigits: 1,
                })}`,
              ),
            ),
          )
        : null,
      ...notes.map((note) => h('p', { class: 'card-note', text: note })),
    );
  }

  hide(): void {
    this.element.hidden = true;
  }
}
