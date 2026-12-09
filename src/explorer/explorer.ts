import './explorer.css';
import type { ProvidedReport } from '../analysis/architecture/provider.ts';
import { localRulesProvider } from '../analysis/architecture/provider.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatNumber, t, textDirection } from '../i18n/i18n.ts';
import type { Building } from '../model/cityModel.ts';
import { h, icon, replaceChildren } from '../ui/dom.ts';
import type { ExplorerCity, ExplorerContext, ExplorerHost } from './context.ts';
import { FindingsView } from './findingsView.ts';
import { FolderView } from './folderView.ts';
import { GraphView } from './graphView.ts';
import type { Lens, LensId } from './lenses.ts';
import { computeLens, LENS_IDS, NO_DATA } from './lenses.ts';
import { PlanView } from './planView.ts';

export type { ExplorerCity, ExplorerHost } from './context.ts';

export type ExplorerTab = 'findings' | 'map' | 'graph' | 'folders';
const TABS: readonly ExplorerTab[] = ['findings', 'map', 'graph', 'folders'];
const TAB_LABELS: Record<ExplorerTab, StringKey> = {
  findings: 'arch.tab.findings',
  map: 'arch.tab.map',
  graph: 'arch.tab.graph',
  folders: 'arch.tab.folders',
};
const CATEGORIES_SHOWN = 10;

/** The data a report was computed from: a new analysis or activity means a new report. */
interface Cached {
  readonly files: ExplorerCity['files'];
  readonly analysis: ExplorerCity['analysis'];
  readonly activity: ExplorerCity['activity'];
  readonly report: Promise<ProvidedReport>;
}

/**
 * The Architecture Explorer: findings from the architecture analysis, the
 * city as a 2D map with colour lenses, the module graph and the folder tree,
 * all linked to the 3D city. Loaded on first use.
 */
export class ArchitectureExplorer {
  readonly element: HTMLElement;
  private readonly host: ExplorerHost;
  private readonly heading = h('bdi', { attrs: { dir: 'ltr' } });
  private readonly meta = h('div', { class: 'arch-meta' });
  private readonly chips = h('div', { class: 'arch-chips' });
  private readonly tablist: HTMLElement;
  private readonly panels = new Map<ExplorerTab, HTMLElement>();
  private readonly tabs = new Map<ExplorerTab, HTMLButtonElement>();
  private readonly findings = new FindingsView();
  private readonly plan: PlanView;
  private readonly graph: GraphView;
  private readonly folders: FolderView;
  private readonly lensBar = h('div', {
    class: 'segmented arch-lenses',
    attrs: { role: 'group' },
    i18nAttrs: { 'aria-label': 'arch.lens.label' },
  });
  private readonly lensToggle: HTMLButtonElement;
  private readonly legend = h('div', { class: 'arch-legend' });
  private tab: ExplorerTab = 'findings';
  private lensId: LensId = 'layer';
  private lens: Lens | null = null;
  private lensOnCity = false;
  private context: ExplorerContext | null = null;
  private cache: Cached | null = null;
  private selected: string | null = null;
  private token = 0;

  constructor(host: ExplorerHost) {
    this.host = host;
    this.plan = new PlanView({
      onSelect: (building) => {
        this.selectBuilding(building);
      },
      describe: (building) => this.describeValue(building),
    });
    this.graph = new GraphView({
      onFlyTo: (module) => {
        this.host.focusFolder(module);
      },
    });
    this.folders = new FolderView({
      onFile: (building) => {
        this.selectBuilding(building);
      },
      onFolder: (path) => {
        this.host.focusFolder(path);
      },
    });
    this.lensToggle = h('button', {
      class: 'toggle arch-lens-city',
      i18n: 'arch.lens.onCity',
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: {
        click: () => {
          this.lensOnCity = !this.lensOnCity;
          this.lensToggle.setAttribute('aria-pressed', this.lensOnCity ? 'true' : 'false');
          this.host.setLens(this.lensOnCity ? (this.lens?.colors ?? null) : null);
        },
      },
    });
    this.tablist = h('div', {
      class: 'arch-tabs',
      attrs: { role: 'tablist' },
      i18nAttrs: { 'aria-label': 'arch.tabs' },
      on: {
        keydown: (event) => {
          this.onTabKey(event);
        },
      },
    });
    for (const tab of TABS) {
      const button = h('button', {
        class: 'arch-tab',
        id: `arch-tab-${tab}`,
        i18n: TAB_LABELS[tab],
        attrs: {
          type: 'button',
          role: 'tab',
          'aria-controls': `arch-panel-${tab}`,
          'aria-selected': 'false',
          tabindex: -1,
        },
        on: {
          click: () => {
            this.selectTab(tab);
          },
        },
      });
      this.tabs.set(tab, button);
      this.tablist.append(button);
      const panel = h('div', {
        class: 'arch-panel',
        id: `arch-panel-${tab}`,
        attrs: { role: 'tabpanel', 'aria-labelledby': `arch-tab-${tab}`, tabindex: 0 },
      });
      panel.hidden = true;
      this.panels.set(tab, panel);
    }
    this.panels.get('findings')?.append(this.findings.element);
    this.panels
      .get('map')
      ?.append(
        h('p', { class: 'arch-note', i18n: 'arch.map.note' }),
        h('div', { class: 'arch-lens-row' }, this.lensBar, this.lensToggle),
        this.plan.element,
        this.legend,
      );
    this.panels.get('graph')?.append(this.graph.element);
    this.panels.get('folders')?.append(this.folders.element);

    this.element = h(
      'aside',
      {
        class: 'explorer-panel',
        id: 'explorer-panel',
        attrs: { 'aria-labelledby': 'explorer-title', tabindex: '-1' },
        on: {
          keydown: (event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              this.host.close();
            }
          },
        },
      },
      h(
        'header',
        { class: 'arch-head' },
        h(
          'div',
          { class: 'arch-head-text' },
          h('p', { class: 'atlas-eyebrow', i18n: 'arch.eyebrow' }),
          h('h2', { class: 'arch-title', id: 'explorer-title' }, this.heading),
          this.meta,
        ),
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'arch.close', 'aria-label': 'arch.close' },
            on: {
              click: () => {
                this.host.close();
              },
            },
          },
          icon('close'),
        ),
      ),
      this.chips,
      this.tablist,
      h('div', { class: 'arch-panels' }, ...this.panels.values()),
    );
    this.element.hidden = true;
    this.selectTab('findings', false);
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  /** The current report (for quests and tests); null until analyzed. */
  get report(): ProvidedReport | null {
    return this.context?.report ?? null;
  }

  /** Open on a city, analyzing it if its data changed since the last time. */
  async show(city: ExplorerCity): Promise<void> {
    this.element.hidden = false;
    const token = ++this.token;
    const cached = this.cache;
    const fresh =
      cached?.files === city.files &&
      cached.analysis === city.analysis &&
      cached.activity === city.activity;
    if (!fresh) {
      this.context = null;
      this.cache = {
        files: city.files,
        analysis: city.analysis,
        activity: city.activity,
        report: this.analyze(city),
      };
    }
    if (!this.context) this.renderLoading(city);
    try {
      const report = await (this.cache?.report ?? this.analyze(city));
      if (token !== this.token) return;
      this.context = { city, report, host: this.host };
      this.render();
    } catch (error) {
      if (token !== this.token) return;
      this.cache = null;
      replaceChildren(
        this.meta,
        h('p', {
          class: 'arch-error',
          text: t('arch.failed', {
            reason: error instanceof Error ? error.message : String(error),
          }),
        }),
      );
    }
  }

  hide(): void {
    this.token++;
    this.element.hidden = true;
    this.findings.collapse();
    this.host.clearCity();
    this.host.setLens(null);
  }

  /** Redraw in the current language. */
  refresh(): void {
    if (!this.visible || !this.context) return;
    this.render();
  }

  /** A building was selected in the city (or the selection was cleared). */
  reveal(path: string | null): void {
    this.selected = path;
    this.findings.reveal(path);
    this.plan.reveal(path);
    this.graph.reveal(path);
    if (this.tab === 'folders') this.folders.reveal(path);
  }

  selectTab(tab: ExplorerTab, focus = false): void {
    this.tab = tab;
    for (const [id, button] of this.tabs) {
      const on = id === tab;
      button.setAttribute('aria-selected', on ? 'true' : 'false');
      button.tabIndex = on ? 0 : -1;
      const panel = this.panels.get(id);
      if (panel) panel.hidden = !on;
    }
    if (focus) this.tabs.get(tab)?.focus();
    if (this.context) this.renderTab();
  }

  private analyze(city: ExplorerCity): Promise<ProvidedReport> {
    // Let the loading state paint before a large analysis runs.
    return new Promise((resolve) => {
      window.setTimeout(resolve, 16);
    }).then(() =>
      localRulesProvider.analyze({
        files: city.files,
        analysis: city.analysis,
        activity: city.activity,
      }),
    );
  }

  private renderLoading(city: ExplorerCity): void {
    this.heading.textContent = city.repo;
    replaceChildren(this.meta, h('p', { class: 'arch-loading', i18n: 'arch.loading' }));
    replaceChildren(this.chips);
  }

  private render(): void {
    const context = this.context;
    if (!context) return;
    const { city, report } = context;
    this.heading.textContent = city.repo;
    const coverage = report.coverage;
    const notes: string[] = [];
    if (coverage.importableFiles === 0) notes.push(t('arch.coverage.none'));
    else if (coverage.analyzedFiles < coverage.importableFiles)
      notes.push(t('arch.coverage.sampled'));
    if (coverage.importableFiles > 0 && coverage.unsupportedFiles > 0) {
      notes.push(t('arch.coverage.unsupported', { count: coverage.unsupportedFiles }));
    }
    if (!coverage.contentIds) notes.push(t('arch.coverage.noIds'));
    replaceChildren(
      this.meta,
      h('p', {
        class: 'arch-provider',
        text: t('arch.provider', { name: t('arch.providerName') }),
      }),
      h('p', {
        class: 'arch-coverage',
        text: [
          t('arch.date', { date: formatDate(city.date) }),
          coverage.importableFiles > 0
            ? t('arch.coverage', {
                analyzed: coverage.analyzedFiles,
                importable: coverage.importableFiles,
                links: coverage.links,
              })
            : '',
        ]
          .filter((part) => part !== '')
          .join(' · '),
      }),
      notes.length === 0
        ? null
        : h('ul', { class: 'arch-notes' }, ...notes.map((note) => h('li', { text: note }))),
    );
    const chip = (label: StringKey, value: number, tab: ExplorerTab): HTMLElement =>
      h(
        'button',
        {
          class: 'arch-chip',
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.selectTab(tab, true);
            },
          },
        },
        h('strong', { text: formatNumber(value) }),
        h('span', { i18n: label }),
      );
    const summary = report.summary;
    replaceChildren(
      this.chips,
      chip('arch.chip.cycles', summary.fileCycles, 'findings'),
      chip('arch.chip.layers', summary.layers, 'graph'),
      chip('arch.chip.hubs', summary.hubs, 'findings'),
      chip('arch.chip.large', summary.largeFiles, 'findings'),
      chip('arch.chip.isolated', summary.isolatedFiles, 'findings'),
      chip('arch.chip.modules', report.modules.length, 'graph'),
    );
    this.findings.show(context);
    this.lens = null;
    this.renderTab();
    if (this.selected !== null) this.reveal(this.selected);
  }

  private renderTab(): void {
    const context = this.context;
    if (!context) return;
    switch (this.tab) {
      case 'findings':
        this.findings.refresh();
        break;
      case 'map':
        this.renderMap(context);
        break;
      case 'graph':
        this.graph.show(context.report);
        break;
      case 'folders':
        this.folders.show(context.city.model);
        this.folders.reveal(this.selected);
        break;
    }
  }

  private renderMap(context: ExplorerContext): void {
    const { city, report } = context;
    if (this.lens?.id !== this.lensId) {
      this.lens = computeLens(this.lensId, {
        model: city.model,
        report,
        branches: city.analysis?.branches ?? null,
        activity: city.activity,
      });
      if (this.lensOnCity) this.host.setLens(this.lens.colors);
    }
    const lens = this.lens;
    replaceChildren(
      this.lensBar,
      ...LENS_IDS.map((id) =>
        h('button', {
          class: 'segment',
          i18n: `arch.lens.${id}`,
          attrs: { type: 'button', 'aria-pressed': id === this.lensId ? 'true' : 'false' },
          on: {
            click: () => {
              this.lensId = id;
              this.renderMap(context);
            },
          },
        }),
      ),
    );
    this.plan.show(
      city.model,
      city.layout,
      lens,
      t('arch.map.label', { lens: t(`arch.lens.${lens.id}`) }),
    );
    this.plan.reveal(this.selected);
    this.renderLegend(lens, city);
  }

  private renderLegend(lens: Lens, city: ExplorerCity): void {
    const legend = lens.legend;
    let note: string;
    switch (lens.id) {
      case 'complexity':
        note =
          legend.covered === 0 ? t('arch.lens.complexity.none') : t('arch.lens.complexity.note');
        break;
      case 'activity':
        note =
          city.activity && city.activity.sampledCommits > 0
            ? t('arch.lens.activity.note', { count: city.activity.sampledCommits })
            : t('arch.lens.activity.none');
        break;
      default:
        note = t(`arch.lens.${lens.id}.note`);
    }
    const swatch = (color: string): HTMLElement =>
      h('i', {
        class: 'arch-swatch',
        attrs: { style: `background:${color}`, 'aria-hidden': 'true' },
      });
    let scale: HTMLElement;
    if (legend.kind === 'categories') {
      const shown = legend.categories.slice(0, CATEGORIES_SHOWN);
      scale = h(
        'ul',
        { class: 'arch-legend-items' },
        ...shown.map((category) =>
          h(
            'li',
            {},
            swatch(category.color),
            h('span', {
              text:
                lens.id === 'layer'
                  ? t('arch.layer.label', { layer: Number(category.label) })
                  : category.label,
            }),
            h('small', { text: formatNumber(category.count) }),
          ),
        ),
        legend.categories.length > shown.length
          ? h('li', {
              text: t('arch.lens.more', { count: legend.categories.length - shown.length }),
            })
          : null,
        lens.id === 'layer'
          ? h('li', {}, swatch(NO_DATA), h('span', { i18n: 'arch.lens.noData' }))
          : null,
      );
    } else {
      const direction = textDirection() === 'rtl' ? 'to left' : 'to right';
      scale = h(
        'div',
        { class: 'arch-ramp' },
        h('span', { text: formatNumber(legend.covered === 0 ? 0 : legend.min) }),
        h('i', {
          class: 'arch-ramp-bar',
          attrs: {
            style: `background:linear-gradient(${direction}, ${legend.stops.join(', ')})`,
            'aria-hidden': 'true',
          },
        }),
        h('span', { text: formatNumber(legend.max) }),
        swatch(NO_DATA),
        h('span', { i18n: 'arch.lens.noData' }),
      );
    }
    replaceChildren(
      this.legend,
      scale,
      h('p', {
        class: 'arch-note',
        text: `${note} ${lens.id === 'language' ? '' : t('arch.lens.covered', { covered: legend.covered, total: legend.total })}`.trim(),
      }),
    );
  }

  private describeValue(building: Building): string {
    const lens = this.lens;
    if (!lens) return '';
    if (lens.id === 'language') return building.language.name;
    const value = lens.values[building.id] ?? Number.NaN;
    if (Number.isNaN(value)) return t('arch.lens.noData');
    switch (lens.id) {
      case 'size':
        return `${t('arch.metric.lines')}: ${building.linesExact ? '' : '≈'}${formatNumber(value)}`;
      case 'complexity':
        return `${t('arch.metric.branches')}: ${formatNumber(value)}`;
      case 'activity':
        return `${t('arch.metric.commits')}: ${formatNumber(value)}`;
      case 'layer':
        return t('arch.layer.label', { layer: value });
      case 'coupling':
        return `${t('arch.metric.importers')}: ${formatNumber(value)}`;
    }
  }

  private selectBuilding(building: Building): void {
    if (building.fileCount > 1) this.host.focusFolder(building.dir);
    else this.host.selectFile(building.path);
  }

  private onTabKey(event: KeyboardEvent): void {
    const index = TABS.indexOf(this.tab);
    const rtl = textDirection() === 'rtl';
    let next = -1;
    if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (index + 1) % TABS.length;
    else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft'))
      next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    const tab = TABS[next];
    if (tab === undefined) return;
    event.preventDefault();
    this.selectTab(tab, true);
  }
}
