import type { Basis, Finding } from '../analysis/architecture/architecture.ts';
import { t, tn } from '../i18n/i18n.ts';
import { h, icon, replaceChildren } from '../ui/dom.ts';
import type { ExplorerContext } from './context.ts';
import type { FindingText } from './findingText.ts';
import { describeFinding, moduleName, searchText } from './findingText.ts';
import { findingsAbout, focusOf } from './focus.ts';

/** Files listed before "show all". */
const FILES_SHOWN = 12;

type BasisFilter = 'all' | Basis;

function fileButton(path: string, onSelect: (path: string) => void): HTMLElement {
  const slash = path.lastIndexOf('/');
  return h(
    'button',
    {
      class: 'arch-file',
      attrs: { type: 'button', title: path },
      on: {
        click: () => {
          onSelect(path);
        },
      },
    },
    h('bdi', { class: 'arch-file-name', text: path.slice(slash + 1), attrs: { dir: 'ltr' } }),
    slash > 0
      ? h('bdi', { class: 'arch-file-dir', text: path.slice(0, slash + 1), attrs: { dir: 'ltr' } })
      : null,
  );
}

/**
 * The findings list: severity, basis, what was found and why it matters,
 * with the evidence one click away. Opening a finding singles out its files
 * (and draws its import links) in the 3D city.
 */
export class FindingsView {
  readonly element = h('div', { class: 'arch-findings' });
  private context: ExplorerContext | null = null;
  private texts = new Map<string, FindingText>();
  private basis: BasisFilter = 'all';
  private query = '';
  private selected: string | null = null;
  private onlySelected = false;
  private open: string | null = null;
  private readonly expandedFiles = new Set<string>();
  private readonly search: HTMLInputElement;
  private readonly filters: HTMLElement;
  private readonly selection = h('div', {
    class: 'arch-selection',
    attrs: { 'aria-live': 'polite' },
  });
  private readonly list = h('ol', { class: 'arch-list' });

  constructor() {
    this.search = h('input', {
      class: 'text-input arch-search',
      attrs: { type: 'search', autocomplete: 'off', spellcheck: 'false', dir: 'auto' },
      i18nAttrs: { placeholder: 'arch.search', 'aria-label': 'arch.search' },
      on: {
        input: () => {
          this.query = this.search.value.trim().toLowerCase();
          this.renderList();
        },
      },
    });
    this.filters = h('div', {
      class: 'segmented arch-basis',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'arch.filter.label' },
    });
    this.element.append(
      h('div', { class: 'arch-toolbar' }, this.filters, this.search),
      this.selection,
      this.list,
    );
  }

  show(context: ExplorerContext): void {
    this.context = context;
    this.open = null;
    this.expandedFiles.clear();
    this.render();
  }

  /** Redraw in the current language, keeping filters and the open finding. */
  refresh(): void {
    this.render();
  }

  /** A building was selected in the city (null: nothing selected). */
  reveal(path: string | null): void {
    this.selected = path;
    if (path === null) this.onlySelected = false;
    this.renderSelection();
    if (this.onlySelected || path === null) this.renderList();
  }

  /** Forget the open finding (the city's spotlight was cleared elsewhere). */
  collapse(): void {
    if (this.open === null) return;
    this.open = null;
    this.renderList();
  }

  private render(): void {
    const context = this.context;
    if (!context) return;
    this.texts = new Map(
      context.report.findings.map((finding) => [finding.id, describeFinding(finding)]),
    );
    const option = (
      value: BasisFilter,
      label: 'arch.filter.all' | 'arch.filter.measured' | 'arch.filter.heuristic',
    ) =>
      h('button', {
        class: 'segment',
        i18n: label,
        attrs: { type: 'button', 'aria-pressed': this.basis === value ? 'true' : 'false' },
        on: {
          click: () => {
            this.basis = value;
            this.render();
          },
        },
      });
    replaceChildren(
      this.filters,
      option('all', 'arch.filter.all'),
      option('measured', 'arch.filter.measured'),
      option('heuristic', 'arch.filter.heuristic'),
    );
    this.renderSelection();
    this.renderList();
  }

  private renderSelection(): void {
    const context = this.context;
    const path = this.selected;
    if (!context || path === null) {
      replaceChildren(this.selection);
      this.selection.hidden = true;
      return;
    }
    const about = findingsAbout(path, context.report.findings, context.report);
    this.selection.hidden = false;
    replaceChildren(
      this.selection,
      h('span', { class: 'arch-selection-label', i18n: 'arch.selected' }),
      h('bdi', { class: 'arch-selection-path', text: path, attrs: { dir: 'ltr' } }),
      h('span', {
        class: 'arch-selection-count',
        text:
          about.length === 0 ? t('arch.selected.none') : tn('arch.selected.findings', about.length),
      }),
      about.length === 0
        ? null
        : h('button', {
            class: 'toggle arch-only',
            i18n: 'arch.selected.only',
            attrs: { type: 'button', 'aria-pressed': this.onlySelected ? 'true' : 'false' },
            on: {
              click: (event) => {
                this.onlySelected = !this.onlySelected;
                (event.currentTarget as HTMLElement).setAttribute(
                  'aria-pressed',
                  this.onlySelected ? 'true' : 'false',
                );
                this.renderList();
              },
            },
          }),
    );
  }

  private visible(): Finding[] {
    const context = this.context;
    if (!context) return [];
    let findings = context.report.findings.filter(
      (finding) => this.basis === 'all' || finding.basis === this.basis,
    );
    if (this.onlySelected && this.selected !== null) {
      const about = new Set(
        findingsAbout(this.selected, findings, context.report).map((finding) => finding.id),
      );
      findings = findings.filter((finding) => about.has(finding.id));
    }
    if (this.query !== '') {
      findings = findings.filter((finding) => {
        const text = this.texts.get(finding.id);
        return text !== undefined && searchText(finding, text).includes(this.query);
      });
    }
    return findings;
  }

  private renderList(): void {
    const context = this.context;
    if (!context) return;
    const findings = this.visible();
    if (context.report.findings.length === 0) {
      replaceChildren(this.list, h('li', { class: 'arch-empty', i18n: 'arch.none' }));
      return;
    }
    if (findings.length === 0) {
      replaceChildren(this.list, h('li', { class: 'arch-empty', i18n: 'arch.empty' }));
      return;
    }
    replaceChildren(this.list, ...findings.map((finding) => this.card(finding, context)));
  }

  private card(finding: Finding, context: ExplorerContext): HTMLElement {
    const text = this.texts.get(finding.id) ?? describeFinding(finding);
    const open = this.open === finding.id;
    const bodyId = `arch-finding-${finding.id.replace(/[^\w-]/g, '_')}`;
    const subject =
      finding.kind === 'module-cycle' ||
      finding.kind === 'coupling' ||
      finding.kind === 'parallel' ||
      finding.kind === 'layers' ||
      finding.kind === 'isolated-files'
        ? ''
        : finding.kind === 'isolated-module'
          ? moduleName(finding.subject)
          : finding.subject;
    const head = h(
      'button',
      {
        class: 'arch-card-head',
        attrs: {
          type: 'button',
          'aria-expanded': open ? 'true' : 'false',
          'aria-controls': bodyId,
        },
        dataset: { key: finding.id },
        on: {
          click: () => {
            this.toggle(finding, context);
          },
        },
      },
      h(
        'span',
        {
          class: 'arch-severity',
          dataset: { severity: finding.severity },
          title: t('arch.severityTitle', { level: t(`arch.severity.${finding.severity}`) }),
        },
        h('i', { attrs: { 'aria-hidden': 'true' } }),
        t(`arch.severity.${finding.severity}`),
      ),
      h('span', {
        class: 'arch-basis-badge',
        dataset: { basis: finding.basis },
        text: t(`arch.basis.${finding.basis}`),
        title: t(
          finding.basis === 'measured' ? 'arch.basis.measuredTitle' : 'arch.basis.heuristicTitle',
        ),
      }),
      h('span', { class: 'arch-card-title', text: text.title }),
      subject === ''
        ? null
        : h('bdi', { class: 'arch-card-subject', text: subject, attrs: { dir: 'ltr' } }),
    );
    return h(
      'li',
      { class: 'arch-card', dataset: { kind: finding.kind, severity: finding.severity } },
      head,
      open ? this.body(finding, text, context, bodyId) : null,
    );
  }

  private toggle(finding: Finding, context: ExplorerContext): void {
    if (this.open === finding.id) {
      this.open = null;
      context.host.clearCity();
    } else {
      this.open = finding.id;
      const focus = focusOf(finding, context.report);
      context.host.showInCity(focus.paths, focus.links);
    }
    this.renderList();
    this.list
      .querySelector<HTMLElement>(`[data-key="${CSS.escape(finding.id)}"]`)
      ?.focus({ preventScroll: true });
  }

  private body(
    finding: Finding,
    text: FindingText,
    context: ExplorerContext,
    id: string,
  ): HTMLElement {
    const select = (path: string): void => {
      context.host.selectFile(path);
    };
    const fly = (module: string): void => {
      context.host.focusFolder(module);
    };
    const expanded = this.expandedFiles.has(finding.id);
    const files = expanded ? finding.files : finding.files.slice(0, FILES_SHOWN);
    const moduleChain = finding.kind === 'module-cycle';
    return h(
      'div',
      { class: 'arch-card-body', id },
      h('p', { class: 'arch-why' }, h('strong', { text: `${t('arch.why')} · ` }), text.why),
      text.metrics.length === 0
        ? null
        : h(
            'dl',
            { class: 'arch-metrics' },
            ...text.metrics.map((metric) =>
              h(
                'div',
                {
                  class: 'arch-metric',
                  dataset: { estimated: metric.estimated ? 'true' : 'false' },
                },
                h('dt', { text: metric.label }),
                h('dd', {
                  text: metric.value,
                  title: metric.estimated ? t('arch.estimated') : undefined,
                  attrs: { dir: 'ltr' },
                }),
              ),
            ),
          ),
      finding.chain.length === 0
        ? null
        : h(
            'div',
            { class: 'arch-chain' },
            h('span', {
              class: 'arch-label',
              i18n: moduleChain
                ? 'arch.chain.modules'
                : finding.kind === 'cycle'
                  ? 'arch.chain.cycle'
                  : 'arch.chain.chain',
            }),
            h(
              'ol',
              { class: 'arch-chain-steps', attrs: { dir: 'ltr' } },
              ...finding.chain.map((step) =>
                h(
                  'li',
                  {},
                  moduleChain
                    ? h('button', {
                        class: 'arch-file',
                        text: moduleName(step),
                        attrs: { type: 'button' },
                        on: {
                          click: () => {
                            fly(step);
                          },
                        },
                      })
                    : fileButton(step, select),
                ),
              ),
            ),
          ),
      finding.links.length === 0 || finding.kind === 'hub'
        ? null
        : h(
            'div',
            { class: 'arch-links' },
            h('span', { class: 'arch-label', i18n: 'arch.links' }),
            h(
              'ul',
              { attrs: { dir: 'ltr' } },
              ...finding.links.map(([from, to]) =>
                h(
                  'li',
                  {},
                  fileButton(from, select),
                  h('span', { class: 'arch-arrow', text: '→' }),
                  fileButton(to, select),
                ),
              ),
            ),
          ),
      this.listsFiles(finding) ? this.fileList(finding, files, expanded, select) : null,
      h('p', { class: 'arch-rule' }, h('strong', { text: `${t('arch.rule')} · ` }), text.rule),
      text.caveats.length === 0
        ? null
        : h(
            'ul',
            { class: 'arch-caveats' },
            ...text.caveats.map((caveat) => h('li', { text: caveat })),
          ),
      h(
        'div',
        { class: 'arch-card-actions' },
        h(
          'button',
          {
            class: 'button ghost arch-action',
            attrs: { type: 'button' },
            on: {
              click: () => {
                const focus = focusOf(finding, context.report);
                context.host.showInCity(focus.paths, focus.links);
              },
            },
          },
          icon('spark', 14),
          h('span', { i18n: 'arch.showInCity' }),
        ),
        h(
          'button',
          {
            class: 'button ghost arch-action',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.open = null;
                context.host.clearCity();
                this.renderList();
              },
            },
          },
          h('span', { i18n: 'arch.clearSpotlight' }),
        ),
      ),
    );
  }

  /** Chains already name their files; a cycle lists its members when the loop does not. */
  private listsFiles(finding: Finding): boolean {
    if (finding.files.length === 0 || finding.kind === 'chain') return false;
    return finding.kind !== 'cycle' || finding.files.length > finding.chain.length - 1;
  }

  private fileList(
    finding: Finding,
    files: readonly string[],
    expanded: boolean,
    select: (path: string) => void,
  ): HTMLElement {
    const total = finding.files.length;
    return h(
      'div',
      { class: 'arch-files' },
      h('span', { class: 'arch-label', i18n: 'arch.files' }),
      h('ul', {}, ...files.map((path) => h('li', {}, fileButton(path, select)))),
      !expanded && total > files.length
        ? h('button', {
            class: 'arch-more',
            text: t('arch.showAll', { count: total }),
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.expandedFiles.add(finding.id);
                this.renderList();
              },
            },
          })
        : null,
    );
  }
}
