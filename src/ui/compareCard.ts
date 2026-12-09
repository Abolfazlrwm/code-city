import type { StringKey } from '../i18n/en.ts';
import { formatNumber, joinList, t } from '../i18n/i18n.ts';
import type { CityStats } from '../model/awards.ts';
import type { CiStatus } from '../model/ci.ts';
import { h, replaceChildren } from './dom.ts';
import type { SummaryAction } from './summaryCard.ts';

/** One side of the comparison. */
export interface CompareSide {
  readonly title: string;
  readonly url: string;
  readonly stars: number;
  readonly stats: CityStats;
  readonly ci: CiStatus | null;
}

interface Row {
  readonly label: StringKey;
  /** Number used to pick the leader (null: no leader for this row). */
  readonly value: (side: CompareSide) => number | null;
  readonly format: (side: CompareSide) => string;
}

const CI_ICON: Record<CiStatus['state'], string> = {
  passing: '☀️',
  failing: '⛈️',
  running: '☁️',
  none: '🌙',
};

const ROWS: readonly Row[] = [
  { label: 'stat.files', value: (s) => s.stats.files, format: (s) => formatNumber(s.stats.files) },
  {
    label: 'stat.lines',
    value: (s) => s.stats.lines,
    format: (s) => formatNumber(s.stats.lines, { notation: 'compact', maximumFractionDigits: 1 }),
  },
  {
    label: 'stat.languages',
    value: (s) => s.stats.languages,
    format: (s) => joinList([formatNumber(s.stats.languages), s.stats.topLanguage ?? '']),
  },
  {
    label: 'stat.tallest',
    value: (s) => s.stats.tallest?.lines ?? null,
    format: (s) => (s.stats.tallest ? formatNumber(s.stats.tallest.lines) : '—'),
  },
  {
    label: 'stat.district',
    value: (s) => s.stats.biggestDistrict?.files ?? null,
    format: (s) => (s.stats.biggestDistrict ? formatNumber(s.stats.biggestDistrict.files) : '—'),
  },
  {
    label: 'stat.ghost',
    value: (s) => s.stats.ghostTownScore,
    format: (s) =>
      s.stats.ghostTownScore === null
        ? '—'
        : formatNumber(s.stats.ghostTownScore, { style: 'percent' }),
  },
  { label: 'stat.fires', value: (s) => s.stats.fires, format: (s) => formatNumber(s.stats.fires) },
  { label: 'stat.ruins', value: (s) => s.stats.ruins, format: (s) => formatNumber(s.stats.ruins) },
  { label: 'stat.roads', value: (s) => s.stats.roads, format: (s) => formatNumber(s.stats.roads) },
  { label: 'stat.stars', value: (s) => s.stars, format: (s) => formatNumber(s.stars) },
  {
    label: 'stat.ci',
    value: () => null,
    format: (s) => (s.ci ? CI_ICON[s.ci.state] : '…'),
  },
];

/** Side-by-side numbers for two cities; the larger value of each row is highlighted. */
export class CompareCard {
  readonly element: HTMLElement;

  constructor() {
    this.element = h('section', { class: 'card compare-card', attrs: { 'aria-live': 'polite' } });
    this.element.hidden = true;
  }

  show(
    left: CompareSide,
    right: CompareSide,
    notes: readonly string[] = [],
    actions: readonly SummaryAction[] = [],
  ): void {
    const header = h(
      'tr',
      {},
      h('th', { attrs: { scope: 'col' } }),
      ...[left, right].map((side) =>
        h(
          'th',
          { attrs: { scope: 'col' } },
          h('a', {
            // A zero-width space lets long names break after the owner, not mid-word.
            text: side.title.replace('/', '/\u200b'),
            attrs: { href: side.url, target: '_blank', rel: 'noopener noreferrer' },
          }),
        ),
      ),
    );
    const rows = ROWS.map((row) => {
      const a = row.value(left);
      const b = row.value(right);
      const lead = a === null || b === null || a === b ? null : a > b ? 0 : 1;
      return h(
        'tr',
        {},
        h('th', { text: t(row.label), attrs: { scope: 'row' } }),
        ...[left, right].map((side, index) =>
          h('td', { class: lead === index ? 'lead' : '', text: row.format(side) }),
        ),
      );
    });
    replaceChildren(
      this.element,
      h('h2', { class: 'card-title', text: t('compare.heading') }),
      h('table', { class: 'compare-table' }, h('thead', {}, header), h('tbody', {}, ...rows)),
      actions.length > 0
        ? h(
            'div',
            { class: 'action-row' },
            ...actions.map((action) =>
              h('button', {
                class: action.id === 'tour' ? 'button tour-launch' : 'button',
                text: action.label,
                dataset: { action: action.id },
                attrs: {
                  type: 'button',
                  disabled: action.disabled,
                  ...(action.title ? { title: action.title } : {}),
                },
                on: { click: action.onClick },
              }),
            ),
          )
        : null,
      ...notes.map((note) => h('p', { class: 'card-note', text: note })),
    );
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
