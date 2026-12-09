import { describe, expect, it } from 'vitest';
import { awardLines, exportFileName } from './cityCard.ts';

describe('exportFileName', () => {
  it('builds safe file names for one or two cities', () => {
    expect(exportFileName(['vitejs/vite'], 'png')).toBe('code-city-vitejs-vite.png');
    expect(exportFileName(['mrdoob/three.js', 'Vuejs/Core'], 'webm')).toBe(
      'code-city-mrdoob-three-js-vs-vuejs-core.webm',
    );
    expect(exportFileName([''], 'png')).toBe('code-city-city.png');
  });
});

describe('awardLines', () => {
  it('turns awards into labelled, localized lines', () => {
    const lines = awardLines([
      { id: 'tallest', icon: '🏙️', subject: 'src/huge.ts', value: 4200 },
      { id: 'ghost', icon: '👻', subject: '', value: 37 },
      { id: 'crossroads', icon: '🚦', subject: 'src/util.ts', value: 98 },
    ]);
    expect(lines).toEqual([
      { label: '🏙️ Tallest tower', value: 'src/huge.ts · 4,200 lines' },
      { label: '👻 Ghost-town score', value: '37% of files untouched for a year' },
      { label: '🚦 Busiest crossroads', value: 'src/util.ts · imported by 98 files' },
    ]);
  });
});
