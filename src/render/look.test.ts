import { describe, expect, it } from 'vitest';
import {
  applyPreset,
  buildingBudget,
  DEFAULT_LOOK,
  matchPreset,
  PRESET_IDS,
  PRESETS,
  resolveQuality,
  sanitizeLook,
} from './look.ts';

describe('look presets', () => {
  it('are visually distinct from one another', () => {
    const signatures = PRESET_IDS.map((id) => JSON.stringify(PRESETS[id]));
    expect(new Set(signatures).size).toBe(PRESET_IDS.length);
    expect(new Set(PRESET_IDS.map((id) => PRESETS[id].palette)).size).toBe(PRESET_IDS.length);
  });

  it('change artistic choices but keep device choices', () => {
    const tuned = {
      ...DEFAULT_LOOK,
      quality: 'low' as const,
      cameraSpeed: 1.6,
      density: 'compact' as const,
    };
    const neon = applyPreset(tuned, 'cyberpunk');
    expect(neon).toMatchObject({ preset: 'cyberpunk', palette: 'neon', timeOfDay: 'night' });
    expect(neon).toMatchObject({ quality: 'low', cameraSpeed: 1.6, density: 'compact' });
    expect(matchPreset({ ...neon, windows: 'off' })).toBe('custom');
    expect(matchPreset(neon)).toBe('cyberpunk');
    // Map labels are an information choice: turning them off keeps the preset.
    expect(matchPreset({ ...neon, labels: false })).toBe('cyberpunk');
  });
});

describe('sanitizeLook', () => {
  it('keeps valid stored values and repairs the rest', () => {
    const look = sanitizeLook({
      palette: 'wireframe',
      timeOfDay: 'noon',
      cameraSpeed: 9,
      streets: 'yes',
    });
    expect(look.palette).toBe('wireframe');
    expect(look.timeOfDay).toBe(DEFAULT_LOOK.timeOfDay);
    expect(look.cameraSpeed).toBe(2);
    expect(look.streets).toBe(DEFAULT_LOOK.streets);
    expect(sanitizeLook({ labels: false }).labels).toBe(false);
    expect(sanitizeLook({ labels: 'no' }).labels).toBe(true);
    expect(sanitizeLook(null)).toEqual(DEFAULT_LOOK);
    expect(sanitizeLook({ ...PRESETS.minimal }).preset).toBe('minimal');
  });

  it('gives looks saved before traffic existed the traffic of their preset', () => {
    const { traffic: _traffic, ...savedMinimal } = PRESETS.minimal;
    expect(sanitizeLook(savedMinimal)).toMatchObject({ preset: 'minimal', traffic: false });
    const { traffic: _cinematic, ...savedCinematic } = PRESETS.cinematic;
    expect(sanitizeLook(savedCinematic)).toMatchObject({ preset: 'cinematic', traffic: true });
    expect(sanitizeLook({ ...PRESETS.minimal, traffic: true }).preset).toBe('custom');
  });
});

describe('device decisions', () => {
  it('lowers quality and the building budget on phones', () => {
    const phone = { coarsePointer: true, devicePixelRatio: 3, shortSide: 390 };
    const laptop = { coarsePointer: false, devicePixelRatio: 2, shortSide: 900 };
    expect(resolveQuality('auto', phone)).toBe('low');
    expect(resolveQuality('auto', laptop)).toBe('high');
    expect(resolveQuality('auto', { ...laptop, devicePixelRatio: 3 })).toBe('medium');
    expect(resolveQuality('high', phone)).toBe('high');
    expect(buildingBudget('full', true)).toBe(12_000);
    expect(buildingBudget('full', false)).toBe(30_000);
    expect(buildingBudget('balanced', false)).toBe(8_000);
    expect(buildingBudget('compact', false)).toBe(2_500);
  });
});
