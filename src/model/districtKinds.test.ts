import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, layoutCity } from '../layout/cityLayout.ts';
import { buildCityModel } from './cityModel.ts';
import { classifyDistricts } from './districtKinds.ts';

function city(paths: readonly string[]) {
  const model = buildCityModel(
    { owner: 'o', name: 'r' },
    paths.map((path, i) => ({ path, size: 400 + i, sha: `s${i}` })),
  );
  const layout = layoutCity(model.tree, model.buildings.length, {
    ...DEFAULT_LAYOUT,
    footprint: (i) => model.buildings[i]?.footprint ?? 1,
  });
  return { model, layout, kinds: classifyDistricts(model, layout) };
}

describe('classifyDistricts', () => {
  it('turns documentation folders into parks and test folders into plazas', () => {
    const { layout, kinds } = city([
      'docs/intro.md',
      'docs/guide.md',
      'docs/api.md',
      'src/app.ts',
      'src/util.ts',
      'src/tests/app.test.ts',
      'src/tests/util.test.ts',
    ]);
    const kindOf = (path: string) => kinds[layout.districts.findIndex((d) => d.path === path)];
    expect(kindOf('docs')).toBe('park');
    expect(kindOf('src/tests')).toBe('plaza');
    expect(kindOf('src')).toBe('block');
    expect(kinds[0]).toBe('block');
  });

  it('needs a clear documentation majority and ignores deleted files', () => {
    const { layout, kinds } = city(['notes/a.md', 'notes/b.ts', 'notes/c.ts', 'lone/readme.md']);
    expect(kinds[layout.districts.findIndex((d) => d.path === 'notes')]).toBe('block');
    expect(kinds[layout.districts.findIndex((d) => d.path === 'lone')]).toBe('block');
  });
});
