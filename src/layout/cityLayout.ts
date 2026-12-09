import type { DirNode, TreeNode } from '../model/fileTree.ts';
import type { Rect } from './treemap.ts';
import { squarify } from './treemap.ts';

export interface LayoutOptions {
  /** Street width around the contents of every district (world units). */
  readonly padding: number;
  /** Fraction of a lot's side kept free on each side of its building (0–0.45). */
  readonly lotMargin: number;
  /** Thickness of each district platform; nested districts stack into terraces. */
  readonly plinthHeight: number;
  /** Building footprint area (world units²) for a file index. Must be > 0. */
  readonly footprint: (fileIndex: number) => number;
}

export const DEFAULT_LAYOUT: Omit<LayoutOptions, 'footprint'> = {
  padding: 1.4,
  lotMargin: 0.14,
  plinthHeight: 0.6,
};

export interface DistrictLayout {
  readonly path: string;
  readonly name: string;
  readonly depth: number;
  /** Minimum corner and size on the ground plane (x → X, z → Z). */
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly d: number;
  /** Bottom and top of this district's platform. */
  readonly baseY: number;
  readonly topY: number;
  readonly fileCount: number;
  /** Index of the parent district, -1 for the root. */
  readonly parent: number;
}

export interface LotLayout {
  readonly fileIndex: number;
  /** Building center on the ground plane. */
  readonly cx: number;
  readonly cz: number;
  /** Building footprint (lot minus margins). */
  readonly w: number;
  readonly d: number;
  /** Elevation the building stands on (top of its district platform). */
  readonly baseY: number;
  readonly district: number;
}

export interface CityLayout {
  readonly districts: readonly DistrictLayout[];
  readonly lots: readonly LotLayout[];
  /** Lot index for each file index, -1 when the file is not in the layout. */
  readonly lotByFile: Int32Array;
  /** The city is a square of this side length centered on the origin. */
  readonly size: number;
}

/**
 * Nested squarified treemap: every folder becomes a district whose area is
 * the sum of its children plus room for a street of `padding` on every side;
 * every file becomes a lot whose building leaves `lotMargin` free around it.
 */
export function layoutCity(root: DirNode, fileCount: number, options: LayoutOptions): CityLayout {
  const margin = Math.min(0.45, Math.max(0, options.lotMargin));
  const lotScale = 1 / ((1 - 2 * margin) * (1 - 2 * margin));
  const areas = new Map<TreeNode, number>();
  const fileCounts = new Map<DirNode, number>();

  const measure = (node: TreeNode): number => {
    if (node.kind === 'file') {
      const area = Math.max(1e-6, options.footprint(node.index)) * lotScale;
      areas.set(node, area);
      return area;
    }
    let content = 0;
    let files = 0;
    for (const child of node.children) {
      content += measure(child);
      files += child.kind === 'file' ? 1 : (fileCounts.get(child) ?? 0);
    }
    const side = Math.sqrt(content) + 2 * options.padding;
    const area = content > 0 ? side * side : 0;
    areas.set(node, area);
    fileCounts.set(node, files);
    return area;
  };

  const rootArea = measure(root);
  const size = Math.sqrt(Math.max(rootArea, 1));
  const districts: DistrictLayout[] = [];
  const lots: LotLayout[] = [];
  const lotByFile = new Int32Array(fileCount).fill(-1);

  const place = (dir: DirNode, rect: Rect, depth: number, parent: number): void => {
    const baseY = depth * options.plinthHeight;
    const districtIndex = districts.length;
    districts.push({
      path: dir.path,
      name: dir.name,
      depth,
      x: rect.x,
      z: rect.y,
      w: rect.w,
      d: rect.h,
      baseY,
      topY: baseY + options.plinthHeight,
      fileCount: fileCounts.get(dir) ?? 0,
      parent,
    });

    const pad = Math.min(options.padding, 0.25 * Math.min(rect.w, rect.h));
    const inner: Rect = {
      x: rect.x + pad,
      y: rect.y + pad,
      w: Math.max(0, rect.w - 2 * pad),
      h: Math.max(0, rect.h - 2 * pad),
    };
    const children = dir.children.filter((child) => (areas.get(child) ?? 0) > 0);
    const rects = squarify(
      children.map((child) => areas.get(child) ?? 0),
      inner,
    );
    children.forEach((child, i) => {
      const childRect = rects[i];
      if (!childRect) {
        return;
      }
      if (child.kind === 'dir') {
        place(child, childRect, depth + 1, districtIndex);
        return;
      }
      lotByFile[child.index] = lots.length;
      lots.push({
        fileIndex: child.index,
        cx: childRect.x + childRect.w / 2,
        cz: childRect.y + childRect.h / 2,
        w: childRect.w * (1 - 2 * margin),
        d: childRect.h * (1 - 2 * margin),
        baseY: baseY + options.plinthHeight,
        district: districtIndex,
      });
    });
  };

  place(root, { x: -size / 2, y: -size / 2, w: size, h: size }, 0, -1);
  return { districts, lots, lotByFile, size };
}
