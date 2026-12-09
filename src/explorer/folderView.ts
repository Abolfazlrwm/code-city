import { formatNumber, t, tn } from '../i18n/i18n.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import type { DirNode } from '../model/fileTree.ts';
import { h, replaceChildren } from '../ui/dom.ts';

export interface FolderHandlers {
  readonly onFile: (building: Building) => void;
  readonly onFolder: (path: string) => void;
}

interface Row {
  readonly key: string;
  readonly depth: number;
  readonly kind: 'dir' | 'file' | 'more';
  readonly path: string;
  readonly name: string;
  readonly dir?: DirNode;
  readonly building?: Building;
  /** Hidden files of a large folder ("more" rows). */
  readonly count?: number;
}

/** Files listed per folder before a "more" row. */
const FILES_PER_FOLDER = 150;
const SEARCH_RESULTS = 200;

/**
 * The folder hierarchy as a keyboard-navigable tree (arrow keys, Home, End,
 * Enter), with a search box. Folders fly over their districts, files visit
 * their buildings.
 */
export class FolderView {
  readonly element = h('div', { class: 'arch-folders' });
  private readonly handlers: FolderHandlers;
  private readonly input: HTMLInputElement;
  private readonly status = h('p', { class: 'arch-note', attrs: { 'aria-live': 'polite' } });
  private readonly tree = h('div', {
    class: 'arch-tree',
    attrs: { role: 'tree' },
    i18nAttrs: { 'aria-label': 'arch.folders.label' },
  });
  private model: CityModel | null = null;
  private readonly expanded = new Set<string>(['']);
  private readonly showAll = new Set<string>();
  private stats = new Map<DirNode, { files: number; lines: number }>();
  private rows: Row[] = [];
  private active = 0;
  private query = '';

  constructor(handlers: FolderHandlers) {
    this.handlers = handlers;
    this.input = h('input', {
      class: 'text-input arch-search',
      attrs: { type: 'search', autocomplete: 'off', spellcheck: 'false', dir: 'auto' },
      i18nAttrs: { placeholder: 'arch.folders.search', 'aria-label': 'arch.folders.search' },
      on: {
        input: () => {
          this.query = this.input.value.trim().toLowerCase();
          this.active = 0;
          this.render();
        },
        keydown: (event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            this.focusRow(0);
          }
        },
      },
    });
    this.tree.addEventListener('keydown', (event) => {
      this.onKey(event);
    });
    this.element.append(
      h('p', { class: 'arch-note', i18n: 'arch.folders.note' }),
      this.input,
      this.status,
      this.tree,
    );
  }

  show(model: CityModel): void {
    if (model !== this.model) {
      this.model = model;
      this.stats = new Map();
      this.count(model.tree);
      this.expanded.clear();
      this.expanded.add('');
      for (const child of model.tree.children) {
        if (child.kind === 'dir' && model.tree.children.length <= 3) this.expanded.add(child.path);
      }
      this.active = 0;
    }
    this.render();
  }

  refresh(): void {
    this.render();
  }

  /** Open the folders down to a file and make it the current row. */
  reveal(path: string | null): void {
    if (path === null || !this.model) return;
    const building = this.model.buildingForFile.get(path);
    if (!building) return;
    let dir = building.dir;
    while (dir !== '') {
      this.expanded.add(dir);
      const slash = dir.lastIndexOf('/');
      dir = slash < 0 ? '' : dir.slice(0, slash);
    }
    this.query = '';
    this.input.value = '';
    this.render();
    const index = this.rows.findIndex((row) => row.kind === 'file' && row.building === building);
    if (index >= 0) {
      this.active = index;
      this.render();
      this.tree
        .querySelector<HTMLElement>(`[data-index="${String(index)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    }
  }

  private count(dir: DirNode): { files: number; lines: number } {
    let files = 0;
    let lines = 0;
    for (const child of dir.children) {
      if (child.kind === 'dir') {
        const inner = this.count(child);
        files += inner.files;
        lines += inner.lines;
      } else {
        const building = this.model?.buildings[child.index];
        if (building?.atHead === true) {
          files += building.fileCount;
          lines += building.lines * building.fileCount;
        }
      }
    }
    const result = { files, lines };
    this.stats.set(dir, result);
    return result;
  }

  private flatten(): Row[] {
    const model = this.model;
    if (!model) return [];
    if (this.query !== '') {
      const matches: Row[] = [];
      for (const building of model.buildings) {
        if (!building.atHead || !building.path.toLowerCase().includes(this.query)) continue;
        matches.push({
          key: building.path,
          depth: 0,
          kind: 'file',
          path: building.path,
          name: building.path,
          building,
        });
        if (matches.length >= SEARCH_RESULTS) break;
      }
      return matches;
    }
    const rows: Row[] = [];
    const visit = (dir: DirNode, depth: number): void => {
      const dirs = dir.children.filter((child) => child.kind === 'dir');
      const files = dir.children.filter((child) => child.kind === 'file');
      for (const child of dirs) {
        if ((this.stats.get(child)?.files ?? 0) === 0) continue;
        rows.push({
          key: `d:${child.path}`,
          depth,
          kind: 'dir',
          path: child.path,
          name: child.name,
          dir: child,
        });
        if (this.expanded.has(child.path)) visit(child, depth + 1);
      }
      const shown = this.showAll.has(dir.path) ? files : files.slice(0, FILES_PER_FOLDER);
      for (const child of shown) {
        const building = model.buildings[child.index];
        if (building?.atHead !== true) continue;
        rows.push({
          key: `f:${child.path}`,
          depth,
          kind: 'file',
          path: child.path,
          name: child.name,
          building,
        });
      }
      if (shown.length < files.length) {
        rows.push({
          key: `m:${dir.path}`,
          depth,
          kind: 'more',
          path: dir.path,
          name: '',
          count: files.length - shown.length,
        });
      }
    };
    visit(model.tree, 0);
    return rows;
  }

  private render(): void {
    this.rows = this.flatten();
    this.active = Math.min(this.active, Math.max(0, this.rows.length - 1));
    if (this.query !== '') {
      this.status.textContent =
        this.rows.length === 0
          ? t('arch.folders.none')
          : tn('arch.folders.results', this.rows.length);
    } else {
      this.status.textContent = '';
    }
    replaceChildren(this.tree, ...this.rows.map((row, index) => this.rowElement(row, index)));
  }

  private rowElement(row: Row, index: number): HTMLElement {
    const open = row.kind === 'dir' && this.expanded.has(row.path);
    const dirStats = row.dir ? this.stats.get(row.dir) : undefined;
    const meta =
      row.kind === 'dir'
        ? tn('arch.module.files', dirStats?.files ?? 0)
        : row.kind === 'file' && row.building
          ? `${row.building.linesExact ? '' : '≈'}${formatNumber(row.building.lines)}`
          : '';
    return h(
      'div',
      {
        class: `arch-tree-row ${row.kind}`,
        attrs: {
          role: 'treeitem',
          tabindex: index === this.active ? 0 : -1,
          'aria-level': row.depth + 1,
          'aria-expanded': row.kind === 'dir' ? (open ? 'true' : 'false') : undefined,
          'aria-selected': index === this.active ? 'true' : 'false',
        },
        dataset: { index: String(index) },
        on: {
          click: () => {
            this.active = index;
            this.activate(row);
          },
        },
      },
      h('span', {
        class: 'arch-tree-indent',
        attrs: { style: `inline-size:${String(row.depth * 14)}px`, 'aria-hidden': 'true' },
      }),
      h('span', {
        class: 'arch-tree-icon',
        text: row.kind === 'dir' ? (open ? '▾' : '▸') : row.kind === 'file' ? '·' : '…',
        attrs: { 'aria-hidden': 'true' },
      }),
      row.kind === 'more'
        ? h('span', {
            class: 'arch-tree-name',
            text: t('arch.folders.more', { count: row.count ?? 0 }),
          })
        : h('bdi', { class: 'arch-tree-name', text: row.name, attrs: { dir: 'ltr' } }),
      meta === '' ? null : h('span', { class: 'arch-tree-meta', text: meta }),
    );
  }

  private activate(row: Row): void {
    if (row.kind === 'dir') {
      if (this.expanded.has(row.path)) this.expanded.delete(row.path);
      else this.expanded.add(row.path);
      this.handlers.onFolder(row.path);
    } else if (row.kind === 'file' && row.building) {
      this.handlers.onFile(row.building);
    } else if (row.kind === 'more') {
      this.showAll.add(row.path);
    }
    this.render();
    this.focusRow(this.active);
  }

  private focusRow(index: number): void {
    if (this.rows.length === 0) return;
    this.active = Math.max(0, Math.min(this.rows.length - 1, index));
    for (const element of this.tree.querySelectorAll<HTMLElement>('[role="treeitem"]')) {
      const mine = element.dataset.index === String(this.active);
      element.tabIndex = mine ? 0 : -1;
      element.setAttribute('aria-selected', mine ? 'true' : 'false');
      if (mine) element.focus();
    }
  }

  private onKey(event: KeyboardEvent): void {
    const row = this.rows[this.active];
    if (!row) return;
    const rtl = getComputedStyle(this.tree).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let handled = true;
    switch (event.key) {
      case 'ArrowDown':
        this.focusRow(this.active + 1);
        break;
      case 'ArrowUp':
        if (this.active === 0) this.input.focus();
        else this.focusRow(this.active - 1);
        break;
      case 'Home':
        this.focusRow(0);
        break;
      case 'End':
        this.focusRow(this.rows.length - 1);
        break;
      case forward:
        if (row.kind === 'dir' && !this.expanded.has(row.path)) {
          this.expanded.add(row.path);
          this.render();
          this.focusRow(this.active);
        } else {
          this.focusRow(this.active + 1);
        }
        break;
      case back:
        if (row.kind === 'dir' && this.expanded.has(row.path)) {
          this.expanded.delete(row.path);
          this.render();
          this.focusRow(this.active);
        } else {
          const parent = this.rows.findLastIndex(
            (other, index) =>
              index < this.active && other.kind === 'dir' && other.depth < row.depth,
          );
          if (parent >= 0) this.focusRow(parent);
        }
        break;
      case 'Enter':
      case ' ':
        this.activate(row);
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
}
