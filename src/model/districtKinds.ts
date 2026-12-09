import type { CityLayout } from '../layout/cityLayout.ts';
import type { CityModel } from './cityModel.ts';

/**
 * What a district platform is paved with. Folders whose own files are mostly
 * documentation become parks; test folders become stone plazas; everything
 * else is a city block. Purely a reading aid derived from the file tree.
 */
export type DistrictKind = 'block' | 'park' | 'plaza';

const TEST_FOLDER = /(?:^|\/)(?:tests?|__tests__|specs?|e2e|testdata|fixtures)$/i;

export function classifyDistricts(model: CityModel, layout: CityLayout): DistrictKind[] {
  const docs = new Uint32Array(layout.districts.length);
  const total = new Uint32Array(layout.districts.length);
  for (const lot of layout.lots) {
    const building = model.buildings[lot.fileIndex];
    if (!building?.atHead) continue;
    total[lot.district] = (total[lot.district] ?? 0) + building.fileCount;
    if (building.language.category === 'docs') {
      docs[lot.district] = (docs[lot.district] ?? 0) + building.fileCount;
    }
  }
  return layout.districts.map((district, index) => {
    if (index === 0) return 'block';
    if (TEST_FOLDER.test(district.path)) return 'plaza';
    const files = total[index] ?? 0;
    return files >= 2 && (docs[index] ?? 0) / files >= 0.6 ? 'park' : 'block';
  });
}
