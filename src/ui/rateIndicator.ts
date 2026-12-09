import type { RateLimitInfo } from '../github/rateLimit.ts';
import { formatClock, formatNumber, joinList, t } from '../i18n/i18n.ts';
import { h, icon, replaceChildren } from './dom.ts';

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

/** Digits in the current language, without grouping (the pill is small). */
function compact(value: number): string {
  return formatNumber(value, { useGrouping: false });
}

/** Small pill showing how much of the GitHub API quota is left. */
export class RateIndicator {
  readonly element: HTMLElement;
  private last: { info: RateLimitInfo | null; hasToken: boolean } = {
    info: null,
    hasToken: false,
  };

  constructor() {
    this.element = h('div', { class: 'rate-pill', dataset: { level: 'unknown' } });
    this.update(null, false);
  }

  /** Redraw in the current language. */
  refresh(): void {
    this.update(this.last.info, this.last.hasToken);
  }

  update(info: RateLimitInfo | null, hasToken: boolean): void {
    this.last = { info, hasToken };
    this.element.dataset.level = rateLevel(info);
    const detail = info
      ? joinList([
          t('rate.remaining', { remaining: info.remaining, limit: info.limit }),
          t('rate.resets', { when: formatClock(info.resetAt) }),
        ])
      : t('rate.unknown');
    this.element.title = `${t('rate.label')}: ${detail}. ${t(hasToken ? 'token.active' : 'token.none')}`;
    replaceChildren(
      this.element,
      h('span', { class: 'rate-dot', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'rate-label', text: t('rate.label') }),
      h('span', {
        class: 'rate-value',
        text: info ? `${compact(info.remaining)}/${compact(info.limit)}` : '–',
      }),
      hasToken
        ? h('span', { class: 'rate-token', attrs: { 'aria-hidden': 'true' } }, icon('key', 13))
        : null,
    );
  }
}
