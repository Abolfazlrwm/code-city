import type { CityLayout } from '../layout/cityLayout.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { h } from '../ui/dom.ts';
import type { Lens } from './lenses.ts';
import { rgbToHex } from './lenses.ts';

export interface PlanHandlers {
  readonly onSelect: (building: Building) => void;
  /** Text for the hover tooltip: the building's value under the current lens. */
  readonly describe: (building: Building) => string;
}

/** Grid cells per side of the hit-test index. */
const GRID = 64;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The city seen from above, drawn on a canvas: districts as nested plates,
 * every building as a rectangle coloured by the current lens. Hovering
 * names a file, clicking flies the 3D camera to it.
 */
export class PlanView {
  readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly tip = h('div', { class: 'arch-plan-tip', attrs: { role: 'presentation' } });
  private readonly handlers: PlanHandlers;
  private model: CityModel | null = null;
  private layout: CityLayout | null = null;
  private lens: Lens | null = null;
  private selected = -1;
  private hovered = -1;
  private grid: number[][] = [];
  private bounds: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private frame = 0;
  private readonly resize: ResizeObserver;

  constructor(handlers: PlanHandlers) {
    this.handlers = handlers;
    this.canvas = h('canvas', { class: 'arch-plan-canvas', attrs: { role: 'img' } });
    this.tip.hidden = true;
    this.element = h('div', { class: 'arch-plan' }, this.canvas, this.tip);
    this.canvas.addEventListener('pointermove', (event) => {
      this.hover(this.pick(event));
      this.placeTip(event);
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hover(-1);
    });
    this.canvas.addEventListener('click', (event) => {
      const id = this.pick(event);
      const building = id >= 0 ? this.model?.buildings[id] : undefined;
      if (building) this.handlers.onSelect(building);
    });
    this.resize = new ResizeObserver(() => {
      this.schedule();
    });
    this.resize.observe(this.element);
  }

  show(model: CityModel, layout: CityLayout, lens: Lens, label: string): void {
    const changed = model !== this.model || layout !== this.layout;
    this.model = model;
    this.layout = layout;
    this.lens = lens;
    this.canvas.setAttribute('aria-label', label);
    if (changed) this.index();
    this.schedule();
  }

  /** Outline a building (null: none). */
  reveal(path: string | null): void {
    const building = path === null ? undefined : this.model?.buildingForFile.get(path);
    this.selected = building?.id ?? -1;
    this.schedule();
  }

  dispose(): void {
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
  }

  private schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.draw();
    });
  }

  /** Bucket every lot into a coarse grid so the pointer finds its building quickly. */
  private index(): void {
    const layout = this.layout;
    if (!layout) return;
    const root = layout.districts[0];
    this.bounds = root
      ? { x: root.x, y: root.z, w: Math.max(root.w, 1e-6), h: Math.max(root.d, 1e-6) }
      : { x: -layout.size / 2, y: -layout.size / 2, w: layout.size, h: layout.size };
    this.grid = Array.from({ length: GRID * GRID }, () => []);
    layout.lots.forEach((lot, index) => {
      const [x0, y0] = this.cell(lot.cx - lot.w / 2, lot.cz - lot.d / 2);
      const [x1, y1] = this.cell(lot.cx + lot.w / 2, lot.cz + lot.d / 2);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) this.grid[y * GRID + x]?.push(index);
      }
    });
  }

  private cell(x: number, y: number): [number, number] {
    const b = this.bounds;
    const cx = Math.floor(((x - b.x) / b.w) * GRID);
    const cy = Math.floor(((y - b.y) / b.h) * GRID);
    return [Math.min(GRID - 1, Math.max(0, cx)), Math.min(GRID - 1, Math.max(0, cy))];
  }

  /** Building id under the pointer, or -1. */
  private pick(event: MouseEvent): number {
    const layout = this.layout;
    const model = this.model;
    if (!layout || !model) return -1;
    const box = this.canvas.getBoundingClientRect();
    const size = Math.min(box.width, box.height);
    const offsetX = (box.width - size) / 2;
    const offsetY = (box.height - size) / 2;
    const b = this.bounds;
    const x = b.x + ((event.clientX - box.left - offsetX) / size) * b.w;
    const y = b.y + ((event.clientY - box.top - offsetY) / size) * b.h;
    const [cx, cy] = this.cell(x, y);
    for (const index of this.grid[cy * GRID + cx] ?? []) {
      const lot = layout.lots[index];
      if (!lot) continue;
      if (Math.abs(x - lot.cx) <= lot.w / 2 && Math.abs(y - lot.cz) <= lot.d / 2) {
        const building = model.buildings[lot.fileIndex];
        if (building?.atHead === true) return building.id;
      }
    }
    return -1;
  }

  private hover(id: number): void {
    if (id === this.hovered) return;
    this.hovered = id;
    const building = id >= 0 ? this.model?.buildings[id] : undefined;
    this.canvas.style.cursor = building ? 'pointer' : 'default';
    if (building) {
      this.tip.replaceChildren(
        h('bdi', { class: 'arch-plan-tip-path', text: building.path, attrs: { dir: 'ltr' } }),
        h('span', { text: this.handlers.describe(building) }),
      );
      this.tip.hidden = false;
    } else {
      this.tip.hidden = true;
    }
    this.schedule();
  }

  private placeTip(event: MouseEvent): void {
    if (this.tip.hidden) return;
    const box = this.element.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const right = x > box.width / 2;
    this.tip.style.left = right ? '' : `${x + 14}px`;
    this.tip.style.right = right ? `${box.width - x + 14}px` : '';
    this.tip.style.top = `${Math.min(y + 14, box.height - 48)}px`;
  }

  private draw(): void {
    const layout = this.layout;
    const model = this.model;
    const lens = this.lens;
    const context = this.canvas.getContext('2d');
    const box = this.element.getBoundingClientRect();
    if (!layout || !model || !lens || !context || box.width === 0) return;
    // The wrapper is a square (CSS aspect-ratio); the plan is centred in it.
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, box.width, box.height);

    const size = Math.min(box.width, box.height);
    const b = this.bounds;
    const scale = size / Math.max(b.w, b.h);
    const offsetX = (box.width - size) / 2;
    const offsetY = (box.height - size) / 2;
    const toX = (x: number): number => offsetX + (x - b.x) * scale;
    const toY = (y: number): number => offsetY + (y - b.y) * scale;

    for (const district of layout.districts) {
      const shade = Math.min(0.2, 0.045 + district.depth * 0.03);
      context.fillStyle = `rgb(160 190 210 / ${shade.toFixed(3)})`;
      context.fillRect(toX(district.x), toY(district.z), district.w * scale, district.d * scale);
    }
    const colors = lens.colors;
    for (const lot of layout.lots) {
      const building = model.buildings[lot.fileIndex];
      if (building?.atHead !== true) continue;
      const i = building.id * 3;
      context.fillStyle = rgbToHex([colors[i] ?? 0, colors[i + 1] ?? 0, colors[i + 2] ?? 0]);
      const w = Math.max(1, lot.w * scale);
      const d = Math.max(1, lot.d * scale);
      context.fillRect(toX(lot.cx) - w / 2, toY(lot.cz) - d / 2, w, d);
    }
    const outline = (id: number, color: string, width: number): void => {
      const lot = layout.lots[layout.lotByFile[id] ?? -1];
      if (!lot) return;
      const w = Math.max(4, lot.w * scale) + 4;
      const d = Math.max(4, lot.d * scale) + 4;
      context.strokeStyle = color;
      context.lineWidth = width;
      context.strokeRect(toX(lot.cx) - w / 2, toY(lot.cz) - d / 2, w, d);
    };
    if (this.selected >= 0) outline(this.selected, '#ffd27a', 2);
    if (this.hovered >= 0 && this.hovered !== this.selected) outline(this.hovered, '#ffffff', 1.5);
  }
}
