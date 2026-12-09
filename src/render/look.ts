/**
 * Everything about how a city looks, independent of what it shows. Presets
 * set the artistic choices; device choices (quality, density, motion, camera
 * speed) stay with the visitor.
 */
export type TimeOfDay = 'auto' | 'day' | 'sunset' | 'night';
export type Palette = 'standard' | 'minimal' | 'neon' | 'realistic' | 'wireframe';
export type Quality = 'auto' | 'low' | 'medium' | 'high';
/** `ci` follows the latest CI run (sunny, clouds, storm). */
export type WeatherMode = 'ci' | 'clear' | 'rain';
export type WindowMode = 'auto' | 'on' | 'off';
export type Density = 'full' | 'balanced' | 'compact';
export type MotionMode = 'system' | 'reduced' | 'full';
export type PresetId = 'cinematic' | 'minimal' | 'cyberpunk' | 'realistic' | 'wireframe';

export interface Look {
  preset: PresetId | 'custom';
  palette: Palette;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  windows: WindowMode;
  /** Street lights, lane markings and trees. */
  streets: boolean;
  /** Drifting light motes in the air. */
  atmosphere: boolean;
  /** Pulses of light running along dependency roads, from importer to imported. */
  traffic: boolean;
  /** Folder names floating over the largest districts. */
  labels: boolean;
  density: Density;
  /** Multiplier for orbit, zoom, keyboard and camera flights (0.5–2). */
  cameraSpeed: number;
  quality: Quality;
  motion: MotionMode;
}

type Artistic = Pick<
  Look,
  'palette' | 'timeOfDay' | 'weather' | 'windows' | 'streets' | 'atmosphere' | 'traffic'
>;

export const PRESETS: Readonly<Record<PresetId, Artistic>> = {
  cinematic: {
    palette: 'standard',
    timeOfDay: 'auto',
    weather: 'ci',
    windows: 'auto',
    streets: true,
    atmosphere: true,
    traffic: true,
  },
  minimal: {
    palette: 'minimal',
    timeOfDay: 'day',
    weather: 'clear',
    windows: 'off',
    streets: false,
    atmosphere: false,
    traffic: false,
  },
  cyberpunk: {
    palette: 'neon',
    timeOfDay: 'night',
    weather: 'ci',
    windows: 'on',
    streets: true,
    atmosphere: true,
    traffic: true,
  },
  realistic: {
    palette: 'realistic',
    timeOfDay: 'day',
    weather: 'ci',
    windows: 'auto',
    streets: true,
    atmosphere: false,
    traffic: false,
  },
  wireframe: {
    palette: 'wireframe',
    timeOfDay: 'night',
    weather: 'clear',
    windows: 'off',
    streets: true,
    atmosphere: false,
    traffic: true,
  },
};

export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

export const DEFAULT_LOOK: Look = {
  preset: 'cinematic',
  ...PRESETS.cinematic,
  labels: true,
  density: 'full',
  cameraSpeed: 1,
  quality: 'auto',
  motion: 'system',
};

const CHOICES = {
  palette: ['standard', 'minimal', 'neon', 'realistic', 'wireframe'],
  timeOfDay: ['auto', 'day', 'sunset', 'night'],
  weather: ['ci', 'clear', 'rain'],
  windows: ['auto', 'on', 'off'],
  density: ['full', 'balanced', 'compact'],
  quality: ['auto', 'low', 'medium', 'high'],
  motion: ['system', 'reduced', 'full'],
} as const;

export const LOOK_CHOICES = CHOICES;

/** Apply a preset's artistic choices, keeping the device choices. */
export function applyPreset(look: Look, preset: PresetId): Look {
  return { ...look, ...PRESETS[preset], preset };
}

/** Which preset matches the artistic choices exactly, or 'custom'. */
export function matchPreset(look: Look): PresetId | 'custom' {
  const keys = Object.keys(PRESETS.cinematic) as (keyof Artistic)[];
  return PRESET_IDS.find((id) => keys.every((key) => PRESETS[id][key] === look[key])) ?? 'custom';
}

function pick<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

/** Repair a look read from storage (unknown keys dropped, invalid values reset). */
export function sanitizeLook(raw: unknown): Look {
  const value = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const speed = typeof value.cameraSpeed === 'number' ? value.cameraSpeed : 1;
  const look: Look = {
    preset: 'custom',
    palette: pick(value.palette, CHOICES.palette, DEFAULT_LOOK.palette),
    timeOfDay: pick(value.timeOfDay, CHOICES.timeOfDay, DEFAULT_LOOK.timeOfDay),
    weather: pick(value.weather, CHOICES.weather, DEFAULT_LOOK.weather),
    windows: pick(value.windows, CHOICES.windows, DEFAULT_LOOK.windows),
    streets: typeof value.streets === 'boolean' ? value.streets : DEFAULT_LOOK.streets,
    atmosphere: typeof value.atmosphere === 'boolean' ? value.atmosphere : DEFAULT_LOOK.atmosphere,
    traffic: DEFAULT_LOOK.traffic,
    labels: typeof value.labels === 'boolean' ? value.labels : DEFAULT_LOOK.labels,
    density: pick(value.density, CHOICES.density, DEFAULT_LOOK.density),
    cameraSpeed: Number.isFinite(speed) ? Math.min(2, Math.max(0.5, speed)) : 1,
    quality: pick(value.quality, CHOICES.quality, DEFAULT_LOOK.quality),
    motion: pick(value.motion, CHOICES.motion, DEFAULT_LOOK.motion),
  };
  // Looks saved before traffic existed take it from the preset they matched.
  if (typeof value.traffic === 'boolean') {
    look.traffic = value.traffic;
  } else {
    const keys = (Object.keys(PRESETS.cinematic) as (keyof Artistic)[]).filter(
      (key) => key !== 'traffic',
    );
    const matched = PRESET_IDS.find((id) => keys.every((key) => PRESETS[id][key] === look[key]));
    if (matched) look.traffic = PRESETS[matched].traffic;
  }
  return { ...look, preset: matchPreset(look) };
}

export interface DeviceHints {
  readonly coarsePointer: boolean;
  readonly devicePixelRatio: number;
  readonly shortSide: number;
}

/** 'auto' quality: phones and tablets get low, very dense screens medium. */
export function resolveQuality(quality: Quality, device: DeviceHints): Exclude<Quality, 'auto'> {
  if (quality !== 'auto') return quality;
  if (device.coarsePointer || device.shortSide < 600) return 'low';
  return device.devicePixelRatio > 2 ? 'medium' : 'high';
}

/** Building budget before small files merge into blocks. */
export function buildingBudget(density: Density, coarsePointer: boolean): number {
  const full = coarsePointer ? 12_000 : 30_000;
  return density === 'full' ? full : density === 'balanced' ? Math.min(full, 8_000) : 2_500;
}

export interface QualityProfile {
  /** Upper bound for the canvas pixel ratio. */
  readonly maxPixelRatio: number;
  /** Shadow map size (0 = no shadows). */
  readonly shadowMap: number;
  readonly particles: number;
  readonly clouds: boolean;
}

export const QUALITY: Readonly<Record<Exclude<Quality, 'auto'>, QualityProfile>> = {
  low: { maxPixelRatio: 1, shadowMap: 0, particles: 0, clouds: false },
  medium: { maxPixelRatio: 1.5, shadowMap: 1024, particles: 450, clouds: true },
  high: { maxPixelRatio: 2, shadowMap: 2048, particles: 900, clouds: true },
};
