import { describe, expect, it } from 'vitest';
import { insetShift, NO_INSETS, panelInsets } from './insets.ts';

const map = { left: 0, top: 0, right: 1440, bottom: 900 };
const rect = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});

describe('panelInsets', () => {
  it('measures a side panel from the edge it stands along', () => {
    const sidePanel = rect(16, 64, 376, 860);
    expect(panelInsets(map, [sidePanel], [])).toEqual({ top: 0, right: 0, bottom: 0, left: 376 });
    // The same panel on the right, as in the Persian layout.
    const rtl = rect(1064, 64, 1424, 860);
    expect(panelInsets(map, [rtl], [])).toEqual({ top: 0, right: 376, bottom: 0, left: 0 });
  });

  it('keeps the widest column on each side and the deepest bar on each edge', () => {
    const insets = panelInsets(
      map,
      [rect(16, 64, 376, 860), rect(1044, 64, 1424, 700), rect(16, 64, 300, 200)],
      [rect(0, 0, 1440, 56), rect(200, 660, 1240, 884), rect(400, 840, 1000, 884)],
    );
    expect(insets).toEqual({ top: 56, right: 396, bottom: 240, left: 376 });
  });

  it('counts a side panel by its width even while it holds no card', () => {
    expect(panelInsets(map, [rect(16, 64, 376, 64)], []).left).toBe(376);
  });

  it('skips hidden panels, which measure zero', () => {
    expect(panelInsets(map, [rect(0, 0, 0, 0)], [rect(0, 0, 0, 0)])).toEqual(NO_INSETS);
  });

  it('leaves an axis alone when panels cover nearly all of it', () => {
    const phone = { left: 0, top: 0, right: 390, bottom: 844 };
    // Toolbar and a sheet over most of the screen: no room to centre in.
    const covered = panelInsets(phone, [], [rect(0, 0, 390, 128), rect(8, 150, 382, 838)]);
    expect(covered).toEqual(NO_INSETS);
    // A sheet over the lower half leaves enough room above it.
    const half = panelInsets(phone, [], [rect(0, 0, 390, 128), rect(8, 400, 382, 838)]);
    expect(half).toEqual({ top: 128, right: 0, bottom: 444, left: 0 });
  });

  it('clamps panels that reach past the map', () => {
    const insets = panelInsets(map, [rect(-40, 0, 300, 900)], [rect(0, -20, 1440, 60)]);
    expect(insets).toEqual({ top: 60, right: 0, bottom: 0, left: 300 });
  });
});

describe('insetShift', () => {
  it('points from the middle of the map to the middle of its free part', () => {
    expect(insetShift({ top: 56, right: 0, bottom: 240, left: 376 })).toEqual({ x: 188, y: 92 });
    expect(insetShift(NO_INSETS)).toEqual({ x: 0, y: 0 });
  });
});
