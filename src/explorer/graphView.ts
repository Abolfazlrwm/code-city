import type { ArchitectureReport, ModuleInfo } from '../analysis/architecture/architecture.ts';
import { formatNumber, t, tn } from '../i18n/i18n.ts';
import { h, replaceChildren } from '../ui/dom.ts';
import { moduleName } from './findingText.ts';
import type { GraphLayout, GraphNode } from './moduleGraph.ts';
import { layoutModuleGraph } from './moduleGraph.ts';

const SVG = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  return element;
}

/** The last one or two folders of a module, for labels under the circles. */
function shortName(id: string): string {
  if (id === '') return t('arch.module.root');
  const parts = id.split('/');
  return parts.length <= 2 ? id : `…/${parts.slice(-2).join('/')}`;
}

export interface GraphHandlers {
  readonly onFlyTo: (module: string) => void;
}

/**
 * Modules as circles in rows by layer, foundations at the bottom, with their
 * import links. Selecting a module lists what it imports and what imports it.
 */
export class GraphView {
  readonly element = h('div', { class: 'arch-graph' });
  private readonly handlers: GraphHandlers;
  private readonly canvas = h('div', { class: 'arch-graph-canvas' });
  private readonly details = h('div', { class: 'arch-module', attrs: { 'aria-live': 'polite' } });
  private report: ArchitectureReport | null = null;
  private layout: GraphLayout | null = null;
  private selected: string | null = null;

  constructor(handlers: GraphHandlers) {
    this.handlers = handlers;
  }

  show(report: ArchitectureReport): void {
    if (report !== this.report) {
      this.report = report;
      this.layout = layoutModuleGraph(report);
      this.selected = null;
    }
    this.render();
  }

  refresh(): void {
    this.render();
  }

  /** Highlight the module of a selected file (null: none). */
  reveal(path: string | null): void {
    const module = path === null ? undefined : this.report?.moduleOf.get(path);
    if (module === undefined || module === this.selected) return;
    this.selected = module;
    this.render();
  }

  private render(): void {
    const report = this.report;
    const layout = this.layout;
    if (!report || !layout) return;
    if (layout.nodes.length === 0) {
      replaceChildren(this.element, h('p', { class: 'arch-empty', i18n: 'arch.graph.empty' }));
      return;
    }
    replaceChildren(
      this.element,
      h('p', { class: 'arch-note', i18n: 'arch.graph.note' }),
      this.canvas,
      h(
        'div',
        { class: 'arch-graph-legend' },
        h('span', { class: 'arch-legend-cycle', i18n: 'arch.graph.cycle' }),
        h('span', { i18n: 'arch.graph.size' }),
        layout.hidden > 0
          ? h('span', { text: t('arch.graph.hidden', { count: layout.hidden }) })
          : null,
      ),
      this.details,
    );
    this.drawGraph(layout);
    this.renderDetails(report);
  }

  private drawGraph(layout: GraphLayout): void {
    const root = svg('svg', {
      class: 'arch-graph-svg',
      viewBox: `0 0 ${layout.width} ${layout.height}`,
      width: layout.width,
      height: layout.height,
      role: 'group',
      'aria-label': t('arch.graph.label'),
    });
    const defs = svg('defs');
    for (const [id, color] of [
      ['arch-arrow', '#7f97a6'],
      ['arch-arrow-hot', '#ff8a7a'],
      ['arch-arrow-on', '#ffd27a'],
    ] as const) {
      const marker = svg('marker', {
        id,
        viewBox: '0 0 8 8',
        refX: 7,
        refY: 4,
        markerWidth: 8,
        markerHeight: 8,
        markerUnits: 'userSpaceOnUse',
        orient: 'auto-start-reverse',
      });
      marker.append(svg('path', { d: 'M0 0 8 4 0 8z', fill: color }));
      defs.append(marker);
    }
    root.append(defs);
    const maxLinks = layout.edges.reduce((most, edge) => Math.max(most, edge.links), 1);
    const edges = svg('g', { class: 'arch-graph-edges' });
    for (const edge of layout.edges) {
      const touches =
        this.selected !== null && (edge.from === this.selected || edge.to === this.selected);
      const path = svg('path', {
        d: edge.path,
        class: `arch-edge${edge.cyclic ? ' cyclic' : ''}${touches ? ' on' : ''}`,
        'stroke-width': (0.8 + 3.2 * Math.sqrt(edge.links / maxLinks)).toFixed(2),
        'marker-end': `url(#${touches ? 'arch-arrow-on' : edge.cyclic ? 'arch-arrow-hot' : 'arch-arrow'})`,
      });
      const title = svg('title');
      title.textContent = `${moduleName(edge.from)} → ${moduleName(edge.to)} · ${formatNumber(edge.links)}`;
      path.append(title);
      edges.append(path);
    }
    root.append(edges);
    const nodes = svg('g', { class: 'arch-graph-nodes' });
    for (const node of layout.nodes) nodes.append(this.nodeElement(node));
    root.append(nodes);
    replaceChildren(this.canvas, root);
  }

  private nodeElement(node: GraphNode): SVGGElement {
    const group = svg('g', {
      class: `arch-node${node.cyclic ? ' cyclic' : ''}${node.id === this.selected ? ' on' : ''}`,
      transform: `translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`,
      tabindex: 0,
      role: 'button',
      'aria-pressed': node.id === this.selected ? 'true' : 'false',
      'aria-label': `${moduleName(node.id)} · ${tn('arch.module.files', node.files)} · ${t('arch.module.layer', { layer: node.layer })}`,
    });
    group.append(svg('circle', { r: node.r.toFixed(1) }));
    const label = svg('text', { y: (node.r + 13).toFixed(1), 'text-anchor': 'middle' });
    label.textContent = shortName(node.id);
    const title = svg('title');
    title.textContent = moduleName(node.id);
    group.append(label, title);
    const choose = (): void => {
      this.selected = node.id;
      this.handlers.onFlyTo(node.id);
      this.render();
      this.canvas.querySelector<SVGGElement>('.arch-node.on')?.focus({ preventScroll: true });
    };
    group.addEventListener('click', choose);
    group.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose();
      }
    });
    return group;
  }

  private renderDetails(report: ArchitectureReport): void {
    const id = this.selected;
    const module = id === null ? undefined : report.modules.find((m) => m.id === id);
    if (!module) {
      replaceChildren(this.details, h('p', { class: 'arch-note', i18n: 'arch.module.pick' }));
      return;
    }
    const linksOf = (direction: 'from' | 'to'): HTMLElement => {
      const rows = report.moduleLinks
        .filter((link) => (direction === 'from' ? link.from : link.to) === module.id)
        .slice(0, 12);
      return h(
        'ul',
        { class: 'arch-module-links' },
        ...rows.map((link) => {
          const other = direction === 'from' ? link.to : link.from;
          return h(
            'li',
            {},
            h('button', {
              class: 'arch-file',
              text: moduleName(other),
              attrs: { type: 'button', dir: 'ltr' },
              on: {
                click: () => {
                  this.selected = other;
                  this.handlers.onFlyTo(other);
                  this.render();
                },
              },
            }),
            h('span', { class: 'arch-module-count', text: formatNumber(link.links) }),
          );
        }),
      );
    };
    replaceChildren(
      this.details,
      h(
        'h4',
        { class: 'arch-module-name' },
        h('bdi', { text: moduleName(module.id), attrs: { dir: 'ltr' } }),
      ),
      h('p', { class: 'arch-module-facts', text: this.facts(module) }),
      h(
        'div',
        { class: 'arch-module-columns' },
        h(
          'div',
          {},
          h('span', { class: 'arch-label', i18n: 'arch.module.dependsOn' }),
          linksOf('from'),
        ),
        h('div', {}, h('span', { class: 'arch-label', i18n: 'arch.module.usedBy' }), linksOf('to')),
      ),
    );
  }

  private facts(module: ModuleInfo): string {
    const parts = [tn('arch.module.files', module.files)];
    if (module.layer !== null) parts.push(t('arch.module.layer', { layer: module.layer }));
    if (module.instability !== null) {
      parts.push(
        t('arch.module.instability', {
          value: formatNumber(module.instability, { maximumFractionDigits: 2 }),
        }),
      );
    }
    return parts.join(' · ');
  }
}
