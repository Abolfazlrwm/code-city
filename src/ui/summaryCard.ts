import { publicLink } from '../util/publicLink.ts';
import type { RepoData } from '../app/loadRepository.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, t } from '../i18n/i18n.ts';
import type { CityModel } from '../model/cityModel.ts';
import { languageStats } from '../model/cityModel.ts';
import { languageByName } from '../model/languages.ts';
import type { CiStatus } from '../model/ci.ts';
import type { HeightScale } from '../model/metrics.ts';
import { HEIGHT_SCALES } from '../model/metrics.ts';
import type { IconName } from './dom.ts';
import { h, icon, replaceChildren } from './dom.ts';

export interface SummaryAction {
  readonly id: string;
  readonly label: string;
  readonly title?: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

const ACTION_ICONS: Record<string, IconName> = {
  tour: 'tour',
  time: 'clock',
  find: 'search',
  card: 'card',
  video: 'film',
  compare: 'compare',
  live: 'arrow',
  insights: 'chart',
  architecture: 'network',
  quests: 'spark',
  timeline: 'commit',
  refresh: 'pulse',
  photo: 'camera',
  together: 'people',
};

const LAUNCH_CLASSES: Record<string, string> = {
  tour: 'button tour-launch',
  insights: 'button insights-launch',
};

export function actionButton(action: SummaryAction): HTMLButtonElement {
  return h(
    'button',
    {
      class: LAUNCH_CLASSES[action.id] ?? 'button',
      dataset: { action: action.id },
      attrs: { type: 'button', disabled: action.disabled, title: action.title },
      on: { click: action.onClick },
    },
    icon(ACTION_ICONS[action.id] ?? 'layers'),
    h('span', { text: action.label }),
  );
}

export interface SummaryOptions {
  readonly snapshotDate: string | null;
  readonly data: RepoData;
  readonly model: CityModel;
  readonly heightScale: HeightScale;
  readonly onHeightScale: (scale: HeightScale) => void;
  readonly roadsVisible: boolean;
  readonly onRoadsVisible: (visible: boolean) => void;
  readonly lifeEffects: boolean;
  readonly onLifeEffects: (enabled: boolean) => void;
  readonly actions: readonly SummaryAction[];
}

const CI_ICON: Record<CiStatus['state'], IconName> = {
  passing: 'sun',
  failing: 'storm',
  running: 'cloud',
  none: 'moon',
};

const CI_TEXT: Record<CiStatus['state'], StringKey> = {
  passing: 'ci.passing',
  failing: 'ci.failing',
  running: 'ci.running',
  none: 'ci.none',
};

function toggle(label: string, title: string, pressed: boolean, onChange: (on: boolean) => void) {
  return h('button', {
    class: 'toggle',
    text: label,
    title,
    attrs: { type: 'button', 'aria-pressed': String(pressed) },
    on: {
      click: (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        const next = button.getAttribute('aria-pressed') !== 'true';
        button.setAttribute('aria-pressed', String(next));
        onChange(next);
      },
    },
  });
}

const HEIGHT_LABELS: Record<HeightScale, StringKey> = {
  sqrt: 'height.sqrt',
  linear: 'height.linear',
  log: 'height.log',
};

/**
 * The two main experiences lead; the rest are grouped so that a first visit
 * is not a wall of buttons. Unknown actions join "More".
 */
const ACTION_GROUPS: readonly {
  readonly title: StringKey | null;
  readonly ids: readonly string[];
}[] = [
  { title: null, ids: ['tour', 'insights'] },
  { title: 'actions.explore', ids: ['architecture', 'quests', 'find', 'timeline', 'time'] },
  { title: 'actions.share', ids: ['card', 'photo', 'video', 'together'] },
  { title: 'actions.more', ids: ['compare', 'refresh', 'live'] },
];

function groupOf(id: string): number {
  const index = ACTION_GROUPS.findIndex((group) => group.ids.includes(id));
  return index < 0 ? ACTION_GROUPS.length - 1 : index;
}

/** Card describing the loaded city: stats, legend, height scale and notes. */
export class SummaryCard {
  readonly element: HTMLElement;
  private readonly notes: HTMLElement;
  private readonly ciLine: HTMLElement;
  private readonly brief = h('p', { class: 'summary-brief', attrs: { role: 'status' } });
  private readonly actionButtons = new Map<string, HTMLButtonElement>();

  constructor() {
    this.element = h('section', { class: 'card summary-card' });
    this.notes = h('div', { class: 'card-notes', attrs: { 'aria-live': 'polite' } });
    this.ciLine = h('p', { class: 'ci-line', attrs: { 'aria-live': 'polite' } });
    this.element.hidden = true;
  }

  /** Show the CI status (null while it is being checked). */
  setCi(status: CiStatus | null): void {
    if (!status) {
      this.ciLine.dataset.state = 'loading';
      replaceChildren(this.ciLine, t('ci.loading'));
      return;
    }
    const link = publicLink(status.url);
    this.ciLine.dataset.state = status.state;
    this.ciLine.title =
      status.failing.length > 0 ? t('ci.failingChecks', { names: status.failing.join(', ') }) : '';
    replaceChildren(
      this.ciLine,
      icon(CI_ICON[status.state], 15),
      t(CI_TEXT[status.state]),
      link
        ? h('a', {
            class: 'ci-link',
            text: t('ci.open'),
            attrs: { href: link, target: '_blank', rel: 'noopener noreferrer' },
          })
        : null,
    );
  }

  show(options: SummaryOptions): void {
    const { data, model } = options;
    const apiLanguages = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
    const totalBytes = apiLanguages.reduce((sum, [, bytes]) => sum + bytes, 0) || 1;
    const legend = languageStats(model).slice(0, 8);
    const stamp = options.snapshotDate ? Date.parse(options.snapshotDate) : Number.NaN;
    const metric = (label: StringKey, value: number): HTMLElement =>
      h(
        'div',
        {},
        h('dt', { text: t(label) }),
        h('dd', { text: formatNumber(value), attrs: { dir: 'ltr' } }),
      );

    const heightButtons = HEIGHT_SCALES.map((scale) =>
      h('button', {
        class: 'segment',
        text: t(HEIGHT_LABELS[scale]),
        attrs: { type: 'button', 'aria-pressed': String(scale === options.heightScale) },
        on: {
          click: (event) => {
            for (const button of heightGroup.querySelectorAll('button')) {
              button.setAttribute('aria-pressed', String(button === event.currentTarget));
            }
            options.onHeightScale(scale);
          },
        },
      }),
    );
    const heightGroup = h(
      'div',
      { class: 'segmented', attrs: { role: 'group', 'aria-label': t('height.label') } },
      ...heightButtons,
    );

    replaceChildren(
      this.element,
      h(
        'div',
        { class: 'summary-source' },
        h('span', {
          class: 'atlas-eyebrow',
          text: t(options.snapshotDate ? 'atlas.snapshot' : 'atlas.live'),
        }),
        Number.isFinite(stamp)
          ? h('time', { text: formatDate(stamp), attrs: { datetime: options.snapshotDate ?? '' } })
          : null,
      ),
      h(
        'h2',
        { class: 'card-title' },
        h('a', {
          text: data.info.fullName,
          attrs: { href: data.info.htmlUrl, target: '_blank', rel: 'noopener noreferrer' },
        }),
      ),
      data.info.description
        ? h('p', {
            class: 'card-text bidi',
            text: data.info.description,
            attrs: { dir: 'auto' },
          })
        : null,
      h(
        'dl',
        { class: 'card-stats key-figures' },
        metric('stat.files', data.tree.files.length),
        metric('stat.languages', apiLanguages.length),
        metric('stat.stars', data.info.stars),
      ),
      apiLanguages.length > 0
        ? h(
            'div',
            { class: 'language-bar', attrs: { role: 'img', 'aria-label': t('summary.bytes') } },
            ...apiLanguages.slice(0, 8).map(([name, bytes]) =>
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
      this.ciLine,
      h('h3', { class: 'card-subtitle', text: t('city.legend') }),
      h(
        'ul',
        { class: 'language-legend' },
        ...legend.map((stat) =>
          h(
            'li',
            {},
            h('span', { class: 'swatch', attrs: { style: `background:${stat.info.color}` } }),
            `${stat.info.name} `,
            h('span', { class: 'muted', text: formatNumber(stat.files) }),
          ),
        ),
      ),
      h(
        'div',
        { class: 'control-row' },
        h('span', { class: 'control-label', text: t('height.label') }),
        heightGroup,
      ),
      h(
        'div',
        { class: 'control-row' },
        toggle(t('roads.toggle'), t('roads.legend'), options.roadsVisible, options.onRoadsVisible),
        toggle(t('life.toggle'), t('life.legend'), options.lifeEffects, options.onLifeEffects),
      ),
      this.renderActions(options.actions),
      this.brief,
      h(
        'details',
        { class: 'analysis-details' },
        h('summary', { i18n: 'atlas.methods' }),
        this.notes,
      ),
    );
    this.element.hidden = false;
  }

  /** Disable an action while it runs (or re-enable it). */
  setActionBusy(id: string, busy: boolean): void {
    const button = this.actionButtons.get(id);
    if (button) {
      button.disabled = busy;
      button.setAttribute('aria-busy', String(busy));
    }
  }

  /** Mirror a disclosure (such as the insights panel) on its action button. */
  setActionExpanded(id: string, expanded: boolean, controls: string): void {
    const button = this.actionButtons.get(id);
    button?.setAttribute('aria-expanded', String(expanded));
    button?.setAttribute('aria-controls', controls);
  }

  focusAction(id: string): void {
    this.actionButtons.get(id)?.focus();
  }

  private renderActions(actions: readonly SummaryAction[]): HTMLElement | null {
    this.actionButtons.clear();
    if (actions.length === 0) {
      return null;
    }
    const groups = ACTION_GROUPS.map((group, index) => {
      const members = actions
        .filter((action) => groupOf(action.id) === index)
        .sort((a, b) => group.ids.indexOf(a.id) - group.ids.indexOf(b.id));
      if (members.length === 0) return null;
      const buttons = members.map((action) => {
        const button = actionButton(action);
        this.actionButtons.set(action.id, button);
        return button;
      });
      if (group.title === null) {
        return h('div', { class: 'action-row city-actions city-actions-lead' }, ...buttons);
      }
      const id = `actions-${String(index)}`;
      return h(
        'div',
        { class: 'action-group', attrs: { role: 'group', 'aria-labelledby': id } },
        h('h3', { class: 'action-group-title', id, i18n: group.title }),
        h('div', { class: 'city-actions' }, ...buttons),
      );
    });
    return h('div', { class: 'city-action-groups' }, ...groups);
  }

  setNotes(notes: readonly string[], headline = ''): void {
    this.brief.textContent = headline;
    replaceChildren(this.notes, ...notes.map((note) => h('p', { class: 'card-note', text: note })));
  }

  hide(): void {
    this.element.hidden = true;
  }
}
