import type { RateLimitInfo } from '../github/rateLimit.ts';
import { formatClock, t } from '../i18n/i18n.ts';
import { h, replaceChildren } from './dom.ts';

export type RateLevel = 'unknown' | 'ok' | 'low' | 'empty';

export function rateLevel(info: RateLimitInfo | null): RateLevel {
  if (!info) {
    return 'unknown';
  }
  if (info.remaining <= 0) {
    return 'empty';
  }
  return info.remaining / Math.max(1, info.limit) < 0.2 ? 'low' : 'ok';
}

/** Small pill showing how much of the GitHub API quota is left. */
export class RateIndicator {
  readonly element: HTMLElement;

  constructor() {
    this.element = h('div', { class: 'rate-pill', dataset: { level: 'unknown' } });
    this.update(null, false);
  }

  update(info: RateLimitInfo | null, hasToken: boolean): void {
    this.element.dataset.level = rateLevel(info);
    const detail = info
      ? `${t('rate.remaining', { remaining: info.remaining, limit: info.limit })} · ${t(
          'rate.resets',
          { when: formatClock(info.resetAt) },
        )}`
      : t('rate.unknown');
    this.element.title = `${t('rate.label')}: ${detail}. ${t(hasToken ? 'token.active' : 'token.none')}`;
    replaceChildren(
      this.element,
      h('span', { class: 'rate-dot', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'rate-label', text: t('rate.label') }),
      h('span', {
        class: 'rate-value',
        text: info ? `${info.remaining}/${info.limit}` : '–',
      }),
      hasToken
        ? h('span', { class: 'rate-token', text: '🔑', attrs: { 'aria-hidden': 'true' } })
        : null,
    );
  }
}
