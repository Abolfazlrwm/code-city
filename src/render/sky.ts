import { Color } from 'three';
import type { Weather } from '../model/ci.ts';
import type { Palette } from './look.ts';

/** Light and sky at one moment: everything the renderer needs. */
export interface Light {
  readonly skyTop: number;
  readonly skyHorizon: number;
  readonly skyBottom: number;
  readonly hemiSky: number;
  readonly hemiGround: number;
  readonly hemiIntensity: number;
  readonly sunColor: number;
  readonly sunIntensity: number;
  /** Sun elevation above the horizon (radians) and azimuth around the city. */
  readonly sunElevation: number;
  readonly sunAzimuth: number;
  /** Window brightness the light calls for. */
  readonly windows: number;
  /** 0 by day, 1 at night: street lights, beacons and aviation lights. */
  readonly night: number;
  readonly stars: number;
  readonly clouds: number;
  readonly cloudColor: number;
  readonly rain: number;
  readonly lightning: boolean;
  readonly fogColor: number;
  /** Fog distance factor: below 1 thickens the haze. */
  readonly fogScale: number;
}

type Phase = 'day' | 'sunset' | 'night';
type TimeLight = Omit<Light, 'clouds' | 'cloudColor' | 'rain' | 'lightning'> & { overcast: number };

export const TIME_LIGHT: Readonly<Record<Phase, TimeLight>> = {
  day: {
    skyTop: 0x3f7fd6,
    skyHorizon: 0xbfd6e8,
    skyBottom: 0x26303d,
    hemiSky: 0xf4f7ff,
    hemiGround: 0x4b5260,
    hemiIntensity: 1.65,
    sunColor: 0xfff1dc,
    sunIntensity: 2.6,
    sunElevation: 0.95,
    sunAzimuth: 0.6,
    windows: 0.32,
    night: 0,
    stars: 0,
    fogColor: 0xb6c8d8,
    fogScale: 1.15,
    overcast: 0x9aa5b4,
  },
  sunset: {
    skyTop: 0x2c3f78,
    skyHorizon: 0xf2a066,
    skyBottom: 0x1c1d2b,
    hemiSky: 0xffd8b8,
    hemiGround: 0x3a3346,
    hemiIntensity: 1.25,
    sunColor: 0xffb070,
    sunIntensity: 2.3,
    sunElevation: 0.22,
    sunAzimuth: 2.25,
    windows: 0.95,
    night: 0.55,
    stars: 0.15,
    fogColor: 0x8a6f78,
    fogScale: 1,
    overcast: 0x6c6573,
  },
  night: {
    skyTop: 0x050a1a,
    skyHorizon: 0x18244a,
    skyBottom: 0x04060c,
    hemiSky: 0x9fb6ff,
    hemiGround: 0x1a1e30,
    hemiIntensity: 0.9,
    sunColor: 0x9fb2ff,
    sunIntensity: 0.65,
    sunElevation: 0.75,
    sunAzimuth: 3.6,
    windows: 1.45,
    night: 1,
    stars: 1,
    fogColor: 0x0d1428,
    fogScale: 0.9,
    overcast: 0x1d2330,
  },
};

interface WeatherEffect {
  /** 0–1: how far the sky turns gray and the sun hides. */
  readonly overcast: number;
  readonly clouds: number;
  readonly rain: number;
  readonly lightning: boolean;
}

export const WEATHER_EFFECT: Readonly<Record<Weather, WeatherEffect>> = {
  sunny: { overcast: 0, clouds: 0.25, rain: 0, lightning: false },
  clear: { overcast: 0, clouds: 0, rain: 0, lightning: false },
  cloudy: { overcast: 0.55, clouds: 0.75, rain: 0, lightning: false },
  storm: { overcast: 0.85, clouds: 1, rain: 1, lightning: true },
};

/** Keyframes of one day for the automatic cycle (phase 0–1). */
const CYCLE: readonly (readonly [number, Phase])[] = [
  [0, 'day'],
  [0.38, 'day'],
  [0.5, 'sunset'],
  [0.6, 'night'],
  [0.86, 'night'],
  [0.94, 'sunset'],
  [1, 'day'],
];

const a = new Color();
const b = new Color();

function mixHex(x: number, y: number, t: number): number {
  return a.setHex(x).lerp(b.setHex(y), t).getHex();
}

function mixTime(x: TimeLight, y: TimeLight, t: number): TimeLight {
  const out: Record<string, number> = {};
  for (const key of Object.keys(x) as (keyof TimeLight)[]) {
    const from = x[key];
    const to = y[key];
    const isColor = /sky|hemiSky|hemiGround|Color|overcast/.test(key) && key !== 'hemiIntensity';
    out[key] = isColor ? mixHex(from, to, t) : from + (to - from) * t;
  }
  return out as unknown as TimeLight;
}

/** The time-of-day light at a phase of the automatic cycle (0 and 1 are both noon). */
export function timeAtPhase(phase: number): TimeLight {
  const p = ((phase % 1) + 1) % 1;
  for (let i = 1; i < CYCLE.length; i++) {
    const [end, to] = CYCLE[i] ?? [1, 'day'];
    const [start, from] = CYCLE[i - 1] ?? [0, 'day'];
    if (p <= end) {
      const t = end === start ? 0 : (p - start) / (end - start);
      return mixTime(TIME_LIGHT[from], TIME_LIGHT[to], t * t * (3 - 2 * t));
    }
  }
  return TIME_LIGHT.day;
}

export function phaseOf(time: Phase): number {
  return time === 'day' ? 0.2 : time === 'sunset' ? 0.5 : 0.72;
}

/** A sky tint per visual style, applied over the time of day. */
const PALETTE_SKY: Partial<Record<Palette, Partial<TimeLight> & { strength: number }>> = {
  neon: {
    skyTop: 0x16062e,
    skyHorizon: 0x7a1d6e,
    skyBottom: 0x07030f,
    fogColor: 0x2a0d3a,
    hemiSky: 0xc0a0ff,
    strength: 0.8,
  },
  wireframe: {
    skyTop: 0x04121f,
    skyHorizon: 0x0a2c45,
    skyBottom: 0x020910,
    fogColor: 0x061a2b,
    hemiSky: 0x9fdcff,
    strength: 0.9,
  },
  minimal: {
    skyTop: 0xc9d2dc,
    skyHorizon: 0xe9edf1,
    skyBottom: 0x9aa3ad,
    fogColor: 0xdfe4ea,
    strength: 0.7,
  },
};

/** Compose the final light from time of day, weather and visual style. */
export function composeLight(time: TimeLight, weather: Weather, palette: Palette): Light {
  const effect = WEATHER_EFFECT[weather];
  const gray = effect.overcast * 0.75;
  let sky = {
    skyTop: mixHex(time.skyTop, time.overcast, gray),
    skyHorizon: mixHex(time.skyHorizon, time.overcast, gray),
    skyBottom: mixHex(time.skyBottom, time.overcast, gray * 0.6),
    fogColor: mixHex(time.fogColor, time.overcast, gray),
    hemiSky: time.hemiSky,
  };
  const tint = PALETTE_SKY[palette];
  if (tint) {
    const s = tint.strength * (palette === 'minimal' ? 1 - time.night * 0.75 : 1);
    sky = {
      skyTop: mixHex(sky.skyTop, tint.skyTop ?? sky.skyTop, s),
      skyHorizon: mixHex(sky.skyHorizon, tint.skyHorizon ?? sky.skyHorizon, s),
      skyBottom: mixHex(sky.skyBottom, tint.skyBottom ?? sky.skyBottom, s),
      fogColor: mixHex(sky.fogColor, tint.fogColor ?? sky.fogColor, s),
      hemiSky: mixHex(sky.hemiSky, tint.hemiSky ?? sky.hemiSky, s * 0.5),
    };
  }
  return {
    ...time,
    ...sky,
    hemiIntensity: time.hemiIntensity * (1 - effect.overcast * 0.35),
    sunIntensity: time.sunIntensity * (1 - effect.overcast * 0.8),
    windows: time.windows + effect.overcast * 0.3,
    stars: time.stars * (1 - effect.overcast),
    clouds: effect.clouds,
    cloudColor: mixHex(time.night > 0.6 ? 0x5a6378 : 0xffffff, time.overcast, gray),
    rain: effect.rain,
    lightning: effect.lightning,
    fogScale: time.fogScale * (1 - effect.overcast * 0.35),
  };
}

/** Linear blend of two lights (used for smooth transitions). */
export function mixLight(x: Light, y: Light, t: number): Light {
  if (t >= 1) return y;
  const out: Record<string, number | boolean> = {};
  for (const key of Object.keys(y) as (keyof Light)[]) {
    const from = x[key];
    const to = y[key];
    if (typeof to === 'boolean') {
      out[key] = to;
    } else if (/sky|hemiSky|hemiGround|Color$/.test(key) && key !== 'hemiIntensity') {
      out[key] = mixHex(from as number, to, t);
    } else {
      out[key] = (from as number) + (to - (from as number)) * t;
    }
  }
  return out as unknown as Light;
}

/** Ground tone by day and at night, and survey-grid ink, per visual style. */
const GROUND: Readonly<Record<Palette, readonly [day: number, night: number, grid: number]>> = {
  standard: [0x3a4550, 0x0f1824, 0x0c2a33],
  realistic: [0x4b4f53, 0x15191f, 0x08090a],
  minimal: [0xc3c8ce, 0x2b3037, 0x000000],
  neon: [0x0c0716, 0x07040e, 0x2a0838],
  wireframe: [0x04121e, 0x020b14, 0x0a3a52],
};

export function groundFor(palette: Palette, night: number, color: Color, grid: Color): void {
  const [day, dark, ink] = GROUND[palette];
  color.setHex(day).lerp(a.setHex(dark), Math.min(1, night * 1.25));
  grid.setHex(ink);
}
