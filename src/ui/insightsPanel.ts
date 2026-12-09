import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, getLocale, t, tn } from '../i18n/i18n.ts';
import type { CiStatus } from '../model/ci.ts';
import type {
  CityInsights,
  HealthSignal,
  RankedItem,
  RankingId,
  RecentChange,
} from '../model/insights.ts';
import { HEALTH_RULES, healthScore } from '../model/insights.ts';
import { formatBytes } from '../util/format.ts';
import { h, icon, replaceChildren } from './dom.ts';

export interface InsightsHandlers {
  readonly onFocusBuilding: (path: string) => void;
  readonly onFocusDistrict: (path: string) => void;
  readonly onClose: () => void;
}

export interface InsightsContext {
  readonly repo: string;
  /** Null while the CI status is being checked. */
  readonly ci: CiStatus | null;
  readonly headTime: number | null;
}

const RANKINGS: readonly RankingId[] = [
  'tallest',
  'largest',
  'districts',
  'active',
  'neighborhoods',
  'connected',
  'hotspots',
  'abandoned',
];

const LANGUAGES_SHOWN = 6;

function percent(share: number): string {
  return formatNumber(share, { style: 'percent', maximumFractionDigits: share < 0.1 ? 1 : 0 });
}

/** File name in front, its folder after it (paths read left to right in every locale). */
function pathLabel(item: RankedItem): HTMLElement {
  if (item.target === 'district') {
    return h(
      'span',
      { class: 'rank-name' },
      h('bdi', {
        class: 'rank-file',
        text: item.path === '' ? t('info.root') : `${item.path}/`,
        attrs: { dir: item.path === '' ? 'auto' : 'ltr' },
      }),
    );
  }
  const slash = item.path.lastIndexOf('/');
  return h(
    'span',
    { class: 'rank-name' },
    h('bdi', { class: 'rank-file', text: item.path.slice(slash + 1), attrs: { dir: 'ltr' } }),
    slash > 0
      ? h('bdi', {
          class: 'rank-dir',
          text: `${item.path.slice(0, slash)}/`,
          attrs: { dir: 'ltr' },
        })
      : null,
  );
}

/**
 * The analyst's view of a city: totals, health signals with their rules,
 * the language mix, rankings and the latest changes. Every entry flies the
 * camera to the building or district it names.
 */
export class InsightsPanel {
  readonly element: HTMLElement;
  private readonly handlers: InsightsHandlers;
  private readonly heading: HTMLElement;
  private readonly body: HTMLElement;
  private ranking: RankingId = 'tallest';
  private last: { insights: CityInsights; context: InsightsContext } | null = null;

  constructor(handlers: InsightsHandlers) {
    this.handlers = handlers;
    this.heading = h('bdi', { attrs: { dir: 'ltr' } });
    this.body = h('div', { class: 'insights-body' });
    this.element = h(
      'aside',
      {
        class: 'insights-panel',
        id: 'insights-panel',
        attrs: { 'aria-labelledby': 'insights-title', tabindex: '-1' },
        on: {
          keydown: (event) => {
            if ((event).key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              this.handlers.onClose();
            }
          },
        },
      },
      h(
        'header',
        { class: 'insights-head' },
        h(
          'div',
          {},
          h('p', { class: 'atlas-eyebrow', i18n: 'insights.title' }),
          h('h2', { class: 'insights-title', id: 'insights-title' }, this.heading),
        ),
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'insights.close', 'aria-label': 'insights.close' },
            on: {
              click: () => {
                this.handlers.onClose();
              },
            },
          },
          icon('close'),
        ),
      ),
      this.body,
    );
    this.element.hidden = true;
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  show(insights: CityInsights, context: InsightsContext): void {
    this.last = { insights, context };
    this.render();
    this.element.hidden = false;
  }

  /** Redraw with the same data (after a language switch). */
  refresh(): void {
    if (this.last && this.visible) this.render();
  }

  hide(): void {
    this.element.hidden = true;
  }

  private render(): void {
    const last = this.last;
    if (!last) return;
    const { insights, context } = last;
    // Keep keyboard focus on the same control across a redraw.
    const active = document.activeElement;
    const focusKey =
      active instanceof HTMLElement && this.element.contains(active)
        ? active.dataset.key
        : undefined;
    this.heading.textContent = context.repo;
    replaceChildren(
      this.body,
      this.totals(insights),
      this.health(insights.health, context),
      this.languages(insights),
      this.rankings(insights),
      this.recent(insights.recent),
      h('p', { class: 'insights-foot', i18n: 'insights.hint' }),
    );
    if (focusKey !== undefined) {
      this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
    }
  }

  private totals({ totals }: CityInsights): HTMLElement {
    const metric = (label: StringKey, value: string, title?: string): HTMLElement =>
      h(
        'div',
        { title },
        h('dt', { i18n: label }),
        h('dd', { text: value, attrs: { dir: 'ltr' } }),
      );
    return h(
      'dl',
      { class: 'insights-totals' },
      metric('insights.files', formatNumber(totals.files)),
      metric('insights.directories', formatNumber(totals.directories)),
      metric(
        totals.linesEstimated ? 'insights.linesEstimated' : 'insights.lines',
        `${totals.linesEstimated ? '≈' : ''}${formatNumber(totals.lines, {
          notation: totals.lines >= 100_000 ? 'compact' : 'standard',
          maximumFractionDigits: 1,
        })}`,
        totals.linesEstimated ? t('insights.linesNote') : undefined,
      ),
      metric('insights.languages', formatNumber(totals.languages)),
      metric('insights.size', formatBytes(totals.bytes, getLocale())),
    );
  }

  private health(signals: readonly HealthSignal[], context: InsightsContext): HTMLElement {
    const score = healthScore(signals);
    return h(
      'section',
      { class: 'insights-section', attrs: { 'aria-labelledby': 'insights-health' } },
      h(
        'h3',
        { class: 'insights-heading', id: 'insights-health' },
        icon('pulse', 15),
        h('span', { i18n: 'insights.health' }),
      ),
      h('p', {
        class: 'health-score',
        text:
          score.known === 0
            ? t('insights.healthNone')
            : t('insights.healthScore', { good: score.good, known: score.known }),
      }),
      h(
        'div',
        { class: 'health-meter', attrs: { 'aria-hidden': 'true' } },
        ...signals.map((signal) => h('i', { dataset: { level: signal.level } })),
      ),
      h('ul', { class: 'health-list' }, ...signals.map((s) => this.healthItem(s, context))),
      h('p', { class: 'insights-note', i18n: 'insights.healthNote' }),
    );
  }

  private healthItem(signal: HealthSignal, context: InsightsContext): HTMLElement {
    const [title, value, rule] = this.describeHealth(signal, context);
    return h(
      'li',
      { class: 'health-item', dataset: { level: signal.level } },
      h('span', { class: 'health-dot', attrs: { 'aria-hidden': 'true' } }),
      h(
        'div',
        { class: 'health-text' },
        h(
          'span',
          { class: 'health-title' },
          h('strong', { text: title }),
          h('span', { class: 'health-level', text: t(`health.level.${signal.level}`) }),
        ),
        h('span', { class: 'health-value', text: value }),
        h('small', { class: 'health-rule', text: rule }),
      ),
    );
  }

  private describeHealth(
    signal: HealthSignal,
    context: InsightsContext,
  ): [title: string, value: string, rule: string] {
    const value = signal.value;
    switch (signal.id) {
      case 'ci':
        return [
          t('health.ci'),
          context.ci === null ? t('health.ci.loading') : t(`health.ci.${context.ci.state}`),
          t('health.ci.rule'),
        ];
      case 'freshness':
        return [
          t('health.freshness'),
          context.headTime === null
            ? t('health.unknown')
            : t(signal.archived ? 'health.freshness.archived' : 'health.freshness.value', {
                date: formatDate(context.headTime),
              }),
          t('health.freshness.rule', { days: HEALTH_RULES.freshDays }),
        ];
      case 'tests':
        return [
          t('health.tests'),
          value === null
            ? t('health.tests.none')
            : t('health.tests.value', { share: percent(value) }),
          t('health.tests.rule', { share: percent(HEALTH_RULES.testShare) }),
        ];
      case 'docs':
        return [
          t('health.docs'),
          signal.level === 'good' ? tn('health.docs.value', value ?? 0) : t('health.docs.missing'),
          t('health.docs.rule'),
        ];
      case 'fixes':
        return [
          t('health.fixes'),
          value === null
            ? t('health.fixes.none')
            : t('health.fixes.value', { share: percent(value) }),
          t('health.fixes.rule', { share: percent(HEALTH_RULES.fixShare) }),
        ];
      case 'dormancy':
        return [
          t('health.dormancy'),
          value === null
            ? t('health.dormancy.none')
            : t('health.dormancy.value', { share: percent(value) }),
          t('health.dormancy.rule', { share: percent(HEALTH_RULES.dormantShare) }),
        ];
    }
  }

  private languages({ languages }: CityInsights): HTMLElement | null {
    if (languages.length === 0) return null;
    const shown = languages.slice(0, LANGUAGES_SHOWN);
    const rest = languages.slice(LANGUAGES_SHOWN);
    const restShare = rest.reduce((sum, language) => sum + language.share, 0);
    return h(
      'section',
      { class: 'insights-section', attrs: { 'aria-labelledby': 'insights-languages' } },
      h(
        'h3',
        { class: 'insights-heading', id: 'insights-languages' },
        icon('layers', 15),
        h('span', { i18n: 'insights.languageMix' }),
      ),
      h(
        'div',
        { class: 'language-bar', attrs: { 'aria-hidden': 'true' } },
        ...shown.map((language) =>
          h('span', {
            class: 'language-segment',
            attrs: { style: `flex-grow:${language.share};background:${language.info.color}` },
          }),
        ),
        restShare > 0
          ? h('span', {
              class: 'language-segment',
              attrs: { style: `flex-grow:${restShare};background:#56636b` },
            })
          : null,
      ),
      h(
        'ol',
        { class: 'language-shares' },
        ...shown.map((language) =>
          h(
            'li',
            {},
            h('span', {
              class: 'swatch',
              attrs: { style: `background:${language.info.color}`, 'aria-hidden': 'true' },
            }),
            h('span', { class: 'language-name', text: language.info.name }),
            h('span', { class: 'language-share', text: percent(language.share) }),
            h('span', { class: 'muted', text: tn('summary.files', language.files) }),
          ),
        ),
        rest.length > 0
          ? h(
              'li',
              {},
              h('span', {
                class: 'swatch',
                attrs: { style: 'background:#56636b', 'aria-hidden': 'true' },
              }),
              h('span', {
                class: 'language-name',
                text: t('insights.otherLanguages', { count: rest.length }),
              }),
              h('span', { class: 'language-share', text: percent(restShare) }),
              h('span', { class: 'muted' }),
            )
          : null,
      ),
      h('p', { class: 'insights-note', i18n: 'insights.languageNote' }),
    );
  }

  private rankings(insights: CityInsights): HTMLElement {
    const tabs = RANKINGS.map((id) =>
      h('button', {
        class: 'rank-tab',
        id: `rank-tab-${id}`,
        dataset: { key: `tab:${id}`, ranking: id },
        i18n: `rank.${id}` as StringKey,
        attrs: {
          type: 'button',
          role: 'tab',
          'aria-selected': String(id === this.ranking),
          'aria-controls': 'rank-panel',
          tabindex: id === this.ranking ? '0' : '-1',
        },
        on: {
          click: () => {
            this.ranking = id;
            this.render();
          },
        },
      }),
    );
    const tablist = h(
      'div',
      {
        class: 'rank-tabs',
        attrs: { role: 'tablist' },
        i18nAttrs: { 'aria-label': 'insights.rankings' },
        on: {
          keydown: (event) => {
            const key = (event).key;
            const rtl = getComputedStyle(tablist).direction === 'rtl';
            const steps: Record<string, number> = {
              ArrowRight: rtl ? -1 : 1,
              ArrowLeft: rtl ? 1 : -1,
              ArrowDown: 1,
              ArrowUp: -1,
            };
            const step = steps[key];
            if (step === undefined && key !== 'Home' && key !== 'End') return;
            event.preventDefault();
            const index = RANKINGS.indexOf(this.ranking);
            const next =
              key === 'Home'
                ? 0
                : key === 'End'
                  ? RANKINGS.length - 1
                  : (index + (step ?? 0) + RANKINGS.length) % RANKINGS.length;
            this.ranking = RANKINGS[next] ?? 'tallest';
            this.render();
            this.body.querySelector<HTMLElement>(`[data-key="tab:${this.ranking}"]`)?.focus();
          },
        },
      },
      ...tabs,
    );
    const ranking = insights.rankings.find((entry) => entry.id === this.ranking);
    const items = ranking?.items ?? null;
    const max = Math.max(1, ...(items ?? []).map((item) => item.value));
    const list =
      items === null
        ? h('p', { class: 'rank-empty', i18n: 'rank.waiting' })
        : items.length === 0
          ? h('p', { class: 'rank-empty', i18n: 'rank.empty' })
          : h(
              'ol',
              { class: 'rank-list' },
              ...items.map((item, index) =>
                h(
                  'li',
                  {},
                  h(
                    'button',
                    {
                      class: 'rank-item',
                      dataset: { key: `rank:${this.ranking}:${item.path}` },
                      attrs: { type: 'button', title: item.path === '' ? '' : item.path },
                      on: {
                        click: () => {
                          this.focus(item);
                        },
                      },
                    },
                    h('span', { class: 'rank-index', text: formatNumber(index + 1) }),
                    pathLabel(item),
                    h('span', { class: 'rank-value', text: this.formatValue(item) }),
                    h(
                      'span',
                      { class: 'rank-bar', attrs: { 'aria-hidden': 'true' } },
                      h('i', { attrs: { style: `inline-size:${(item.value / max) * 100}%` } }),
                    ),
                  ),
                ),
              ),
            );
    return h(
      'section',
      { class: 'insights-section', attrs: { 'aria-labelledby': 'insights-rankings' } },
      h(
        'h3',
        { class: 'insights-heading', id: 'insights-rankings' },
        icon('chart', 15),
        h('span', { i18n: 'insights.rankings' }),
      ),
      tablist,
      h(
        'div',
        {
          class: 'rank-panel',
          id: 'rank-panel',
          attrs: { role: 'tabpanel', 'aria-labelledby': `rank-tab-${this.ranking}` },
        },
        h('p', { class: 'insights-note', i18n: `rank.${this.ranking}.note` as StringKey }),
        list,
      ),
    );
  }

  private formatValue(item: RankedItem): string {
    switch (this.ranking) {
      case 'tallest':
      case 'abandoned':
        return `${item.estimated ? '≈' : ''}${tn('insights.lineCount', item.value)}`;
      case 'largest':
        return formatBytes(item.value, getLocale());
      case 'districts':
        return tn('summary.files', item.value);
      case 'active':
        return tn('insights.commitCount', item.value);
      case 'neighborhoods':
        return `${tn('insights.commitCount', item.value)} · ${tn('summary.files', item.extra ?? 0)}`;
      case 'connected':
        return tn('insights.linkCount', item.value);
      case 'hotspots':
        return tn('insights.importerCount', item.value);
    }
  }

  private recent(recent: readonly RecentChange[] | null): HTMLElement {
    return h(
      'section',
      { class: 'insights-section', attrs: { 'aria-labelledby': 'insights-recent' } },
      h(
        'h3',
        { class: 'insights-heading', id: 'insights-recent' },
        icon('commit', 15),
        h('span', { i18n: 'insights.recent' }),
      ),
      recent === null
        ? h('p', { class: 'rank-empty', i18n: 'rank.waiting' })
        : recent.length === 0
          ? h('p', { class: 'rank-empty', i18n: 'insights.noRecent' })
          : h(
              'ol',
              { class: 'recent-list' },
              ...recent.map((change, index) => {
                const first = change.paths[0];
                const others = change.files - 1;
                return h(
                  'li',
                  {},
                  h(
                    'button',
                    {
                      class: 'recent-item',
                      dataset: { key: `recent:${String(index)}` },
                      attrs: { type: 'button', title: change.paths.join('\n') },
                      on: {
                        click: () => {
                          if (first !== undefined) this.handlers.onFocusBuilding(first);
                        },
                      },
                    },
                    h('bdi', {
                      class: 'recent-message',
                      text: change.message === '' ? t('insights.noMessage') : change.message,
                      attrs: { dir: 'auto' },
                    }),
                    h(
                      'span',
                      { class: 'recent-meta' },
                      change.author
                        ? h('bdi', { text: change.author, attrs: { dir: 'auto' } })
                        : null,
                      h('time', {
                        text: formatDate(change.time),
                        attrs: { datetime: new Date(change.time).toISOString() },
                      }),
                    ),
                    first === undefined
                      ? null
                      : h(
                          'span',
                          { class: 'recent-files' },
                          h('bdi', { text: first, attrs: { dir: 'ltr' } }),
                          others > 0
                            ? h('span', {
                                class: 'muted',
                                text: t('insights.moreFiles', { count: others }),
                              })
                            : null,
                        ),
                  ),
                );
              }),
            ),
      h('p', { class: 'insights-note', i18n: 'insights.recentNote' }),
    );
  }

  private focus(item: RankedItem): void {
    if (item.target === 'district') this.handlers.onFocusDistrict(item.path);
    else this.handlers.onFocusBuilding(item.path);
  }
}
