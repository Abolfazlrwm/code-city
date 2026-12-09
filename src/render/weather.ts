import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Fog,
  Group,
  LineSegments,
  Mesh,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { Weather } from '../model/ci.ts';
import { createRandom } from '../util/random.ts';
import { onMotionChange, reducedMotion } from './motion.ts';
import type { Stage } from './stage.ts';

interface Preset {
  readonly skyTop: number;
  readonly skyHorizon: number;
  readonly skyBottom: number;
  readonly hemiSky: number;
  readonly hemiGround: number;
  readonly hemiIntensity: number;
  readonly sunColor: number;
  readonly sunIntensity: number;
  /** Sun elevation above the horizon, radians. */
  readonly sunElevation: number;
  readonly windows: number;
  readonly rain: number;
  readonly clouds: number;
  readonly cloudColor: number;
  readonly stars: number;
  readonly lightning: boolean;
}

export const WEATHER_PRESETS: Record<Weather, Preset> = {
  sunny: {
    skyTop: 0x2f6fcf,
    skyHorizon: 0xf3c08a,
    skyBottom: 0x1d2438,
    hemiSky: 0xfff3e0,
    hemiGround: 0x3a3f55,
    hemiIntensity: 1.7,
    sunColor: 0xffd6a0,
    sunIntensity: 2.9,
    sunElevation: 0.45,
    windows: 0.55,
    rain: 0,
    clouds: 0.25,
    cloudColor: 0xffffff,
    stars: 0,
    lightning: false,
  },
  cloudy: {
    skyTop: 0x4a5568,
    skyHorizon: 0x8b95a7,
    skyBottom: 0x1f242e,
    hemiSky: 0xdde3ee,
    hemiGround: 0x2a2e38,
    hemiIntensity: 1.35,
    sunColor: 0xdfe6f0,
    sunIntensity: 1.0,
    sunElevation: 0.7,
    windows: 0.9,
    rain: 0,
    clouds: 0.75,
    cloudColor: 0xc4cad6,
    stars: 0,
    lightning: false,
  },
  storm: {
    skyTop: 0x0b0e16,
    skyHorizon: 0x2a3140,
    skyBottom: 0x06080c,
    hemiSky: 0x93a3c4,
    hemiGround: 0x14161c,
    hemiIntensity: 0.75,
    sunColor: 0x8a98b8,
    sunIntensity: 0.45,
    sunElevation: 0.9,
    windows: 1.25,
    rain: 1,
    clouds: 1,
    cloudColor: 0x3a404c,
    stars: 0,
    lightning: true,
  },
  clear: {
    skyTop: 0x060a18,
    skyHorizon: 0x1b2442,
    skyBottom: 0x05070d,
    hemiSky: 0xbcd2ff,
    hemiGround: 0x202436,
    hemiIntensity: 1.25,
    sunColor: 0xaebfff,
    sunIntensity: 1.4,
    sunElevation: 0.6,
    windows: 1.1,
    rain: 0,
    clouds: 0,
    cloudColor: 0xffffff,
    stars: 1,
    lightning: false,
  },
};

const SKY_VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 bottomColor;
uniform float flash;
varying vec3 vDirection;
void main() {
  float h = vDirection.y;
  vec3 color = h > 0.0
    ? mix(horizonColor, topColor, pow(min(1.0, h), 0.55))
    : mix(horizonColor, bottomColor, pow(min(1.0, -h), 0.35));
  gl_FragColor = vec4(color + vec3(0.55, 0.6, 0.75) * flash, 1.0);
  #include <colorspace_fragment>
}
`;

const RAIN_VERTEX = /* glsl */ `
attribute float aOffset;
attribute float aEnd;
uniform float uTime;
uniform float uHeight;
uniform float uLength;
uniform float uSpan;
uniform vec3 uCenter;
varying float vAlpha;
void main() {
  // position.xz is a unit square, position.y a start phase; all sizes are world units.
  float fall = mod(position.y * uHeight - uTime * uHeight * 0.9 + aOffset, uHeight);
  vec3 p = vec3(
    uCenter.x + position.x * uSpan + aEnd * uLength * 0.12,
    fall + aEnd * uLength,
    uCenter.z + position.z * uSpan
  );
  vAlpha = aEnd;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const RAIN_FRAGMENT = /* glsl */ `
uniform float uOpacity;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(0.72, 0.8, 0.95, uOpacity * (0.35 + 0.65 * vAlpha));
}
`;

const RAIN_STREAKS = 6000;
const CLOUDS = 16;
const STARS = 900;

function cloudTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    const random = createRandom(7);
    for (let i = 0; i < 14; i++) {
      const x = 50 + random() * 156;
      const y = 50 + random() * 30;
      const radius = 22 + random() * 34;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(255,255,255,0.55)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 256, 128);
    }
  }
  return new CanvasTexture(canvas);
}

interface Mix {
  from: Preset;
  to: Preset;
  t: number;
}

const colorA = new Color();
const colorB = new Color();

function mixColor(a: number, b: number, t: number, target: Color): Color {
  return target.setHex(a).lerp(colorB.setHex(b), t);
}

function mixNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Sky, light and weather effects driven by CI status: sunny for passing
 * builds, a storm with rain and lightning for failing ones, clouds while CI
 * runs and a starry night when there is no CI. Effects animate on the GPU and
 * only keep the render loop busy while something actually moves.
 */
export class WeatherSystem {
  readonly group = new Group();
  /** Called with the window brightness that suits the current light. */
  onWindowIntensity: ((intensity: number) => void) | null = null;

  private readonly stage: Stage;
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly clouds: Sprite[] = [];
  private readonly stars: Points<BufferGeometry, PointsMaterial>;
  private readonly stopFrames: () => void;
  private readonly stopMotion: () => void;
  private mix: Mix;
  private current: Weather = 'clear';
  private effects = true;
  private reducedMotion: boolean;
  private time = 0;
  private flash = 0;
  /** Seconds since the last strike (Infinity when none is fading). */
  private strikeAge = Number.POSITIVE_INFINITY;
  private nextLightning = 4;
  private cityRadius = 200;
  private cityHeight = 50;

  constructor(stage: Stage) {
    this.stage = stage;
    this.reducedMotion = reducedMotion();
    this.stopMotion = onMotionChange((reduced) => {
      this.reducedMotion = reduced;
      this.applyVisibility();
      this.stage.requestRender();
    });

    this.sky = new Mesh(
      new SphereGeometry(1, 32, 16),
      new ShaderMaterial({
        uniforms: {
          topColor: { value: new Color() },
          horizonColor: { value: new Color() },
          bottomColor: { value: new Color() },
          flash: { value: 0 },
        },
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.sky.onBeforeRender = (_renderer, _scene, camera) => {
      this.sky.position.copy(camera.position);
      this.sky.scale.setScalar(this.stage.camera.far * 0.9);
      this.sky.updateMatrixWorld();
    };

    this.rain = this.createRain();
    this.stars = this.createStars();
    const texture = cloudTexture();
    const random = createRandom(11);
    for (let i = 0; i < CLOUDS; i++) {
      const sprite = new Sprite(
        new SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.7 }),
      );
      sprite.userData = {
        angle: random() * Math.PI * 2,
        radius: 0.2 + random() * 0.9,
        lift: random(),
      };
      this.clouds.push(sprite);
      this.group.add(sprite);
    }

    this.group.add(this.sky, this.rain, this.stars);
    stage.scene.add(this.group);
    this.mix = { from: WEATHER_PRESETS.clear, to: WEATHER_PRESETS.clear, t: 1 };
    this.apply();
    this.stopFrames = stage.onFrame((delta) => this.tick(delta));
  }

  get weather(): Weather {
    return this.current;
  }

  /** Window brightness that suits the current light. */
  get windowIntensity(): number {
    return this.blended().windows;
  }

  /** Fit rain and clouds to the city size. */
  setCitySize(radius: number, height: number): void {
    this.cityRadius = Math.max(40, radius);
    this.cityHeight = Math.max(20, height);
    this.layoutClouds();
    this.stage.requestRender();
  }

  setWeather(weather: Weather, animate = true): void {
    const target = WEATHER_PRESETS[weather];
    this.current = weather;
    this.mix = { from: this.blended(), to: target, t: animate && !this.reducedMotion ? 0 : 1 };
    this.applyVisibility();
    this.apply();
  }

  /** Turn particles, clouds and lightning on or off (sky and light always follow the weather). */
  setEffectsEnabled(enabled: boolean): void {
    this.effects = enabled;
    this.applyVisibility();
    this.stage.requestRender();
  }

  dispose(): void {
    this.stopFrames();
    this.stopMotion();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.rain.geometry.dispose();
    this.rain.material.dispose();
    this.stars.geometry.dispose();
    this.stars.material.dispose();
    for (const cloud of this.clouds) {
      cloud.material.map?.dispose();
      cloud.material.dispose();
    }
    this.group.removeFromParent();
  }

  private createRain(): LineSegments<BufferGeometry, ShaderMaterial> {
    const random = createRandom(3);
    const positions = new Float32Array(RAIN_STREAKS * 6);
    const offsets = new Float32Array(RAIN_STREAKS * 2);
    const ends = new Float32Array(RAIN_STREAKS * 2);
    for (let i = 0; i < RAIN_STREAKS; i++) {
      const x = random() * 2 - 1;
      const z = random() * 2 - 1;
      const y = random();
      positions.set([x, y, z, x, y, z], i * 6);
      const offset = random() * 1000;
      offsets.set([offset, offset], i * 2);
      ends.set([0, 1], i * 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aOffset', new BufferAttribute(offsets, 1));
    geometry.setAttribute('aEnd', new BufferAttribute(ends, 1));
    const material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHeight: { value: 100 },
        uLength: { value: 2 },
        uSpan: { value: 200 },
        uCenter: { value: new Vector3() },
        uOpacity: { value: 0.5 },
      },
      vertexShader: RAIN_VERTEX,
      fragmentShader: RAIN_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    const rain = new LineSegments(geometry, material);
    rain.frustumCulled = false;
    rain.visible = false;
    return rain;
  }

  private createStars(): Points<BufferGeometry, PointsMaterial> {
    const random = createRandom(5);
    const positions = new Float32Array(STARS * 3);
    for (let i = 0; i < STARS; i++) {
      // Upper hemisphere directions, denser towards the horizon.
      const theta = random() * Math.PI * 2;
      const y = 0.05 + random() ** 1.6 * 0.95;
      const r = Math.sqrt(1 - y * y);
      positions.set([Math.cos(theta) * r, y, Math.sin(theta) * r], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = new PointsMaterial({
      color: 0xeef3ff,
      size: 2.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    });
    const stars = new Points(geometry, material);
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    stars.onBeforeRender = (_renderer, _scene, camera) => {
      stars.position.copy(camera.position);
      stars.scale.setScalar(this.stage.camera.far * 0.85);
      stars.updateMatrixWorld();
    };
    return stars;
  }

  private layoutClouds(): void {
    const altitude = this.cityHeight * 1.4 + this.cityRadius * 0.25;
    for (const cloud of this.clouds) {
      const data = cloud.userData as { angle: number; radius: number; lift: number };
      const distance = data.radius * this.cityRadius * 1.3;
      cloud.position.set(
        Math.cos(data.angle) * distance,
        altitude * (0.85 + data.lift * 0.4),
        Math.sin(data.angle) * distance,
      );
      const size = this.cityRadius * (0.45 + data.lift * 0.35);
      cloud.scale.set(size * 2, size, 1);
    }
  }

  private blended(): Preset {
    const { from, to, t } = this.mix;
    if (t >= 1) {
      return to;
    }
    return {
      skyTop: mixColor(from.skyTop, to.skyTop, t, colorA).getHex(),
      skyHorizon: mixColor(from.skyHorizon, to.skyHorizon, t, colorA).getHex(),
      skyBottom: mixColor(from.skyBottom, to.skyBottom, t, colorA).getHex(),
      hemiSky: mixColor(from.hemiSky, to.hemiSky, t, colorA).getHex(),
      hemiGround: mixColor(from.hemiGround, to.hemiGround, t, colorA).getHex(),
      hemiIntensity: mixNumber(from.hemiIntensity, to.hemiIntensity, t),
      sunColor: mixColor(from.sunColor, to.sunColor, t, colorA).getHex(),
      sunIntensity: mixNumber(from.sunIntensity, to.sunIntensity, t),
      sunElevation: mixNumber(from.sunElevation, to.sunElevation, t),
      windows: mixNumber(from.windows, to.windows, t),
      rain: mixNumber(from.rain, to.rain, t),
      clouds: mixNumber(from.clouds, to.clouds, t),
      cloudColor: mixColor(from.cloudColor, to.cloudColor, t, colorA).getHex(),
      stars: mixNumber(from.stars, to.stars, t),
      lightning: to.lightning,
    };
  }

  private applyVisibility(): void {
    const target = this.mix.to;
    const moving = this.effects && !this.reducedMotion;
    this.rain.visible = moving && (target.rain > 0 || this.mix.from.rain > 0);
    for (const cloud of this.clouds) {
      cloud.visible = this.effects && (target.clouds > 0 || this.mix.from.clouds > 0);
    }
  }

  private apply(): void {
    const preset = this.blended();
    const uniforms = this.sky.material.uniforms as Record<string, { value: unknown }>;
    (uniforms.topColor?.value as Color).setHex(preset.skyTop);
    (uniforms.horizonColor?.value as Color).setHex(preset.skyHorizon);
    (uniforms.bottomColor?.value as Color).setHex(preset.skyBottom);
    if (uniforms.flash) {
      uniforms.flash.value = this.flash * 0.6;
    }

    const { scene, hemiLight, sunLight } = this.stage;
    scene.background = null;
    if (scene.fog instanceof Fog) {
      scene.fog.color.setHex(preset.skyHorizon).lerp(colorA.setHex(preset.skyBottom), 0.35);
    }
    hemiLight.color.setHex(preset.hemiSky);
    hemiLight.groundColor.setHex(preset.hemiGround);
    hemiLight.intensity = preset.hemiIntensity + this.flash * 2.2;
    sunLight.color.setHex(preset.sunColor);
    sunLight.intensity = preset.sunIntensity;
    const elevation = preset.sunElevation;
    sunLight.position.set(
      -Math.cos(elevation) * 0.8,
      Math.sin(elevation),
      Math.cos(elevation) * 0.6,
    );
    sunLight.position.multiplyScalar(500);

    const rainUniforms = this.rain.material.uniforms as Record<string, { value: unknown }>;
    if (rainUniforms.uOpacity) {
      rainUniforms.uOpacity.value = 0.4 * preset.rain;
    }
    this.stars.material.opacity = 0.85 * preset.stars;
    this.stars.visible = preset.stars > 0.01;
    for (const cloud of this.clouds) {
      cloud.material.color.setHex(preset.cloudColor);
      cloud.material.opacity = 0.75 * preset.clouds;
    }
    this.onWindowIntensity?.(preset.windows);
    this.stage.requestRender();
  }

  private tick(delta: number): boolean {
    let animating = false;
    if (this.mix.t < 1) {
      this.mix.t = Math.min(1, this.mix.t + delta / 1.5);
      animating = true;
      if (this.mix.t >= 1) {
        this.applyVisibility();
      }
    }

    const moving = this.effects && !this.reducedMotion;
    const preset = this.mix.to;
    if (moving && preset.rain > 0 && this.rain.visible) {
      this.time += delta;
      const target = this.stage.controls.target;
      const uniforms = this.rain.material.uniforms as Record<string, { value: unknown }>;
      if (uniforms.uTime && uniforms.uHeight && uniforms.uLength && uniforms.uSpan) {
        uniforms.uTime.value = this.time;
        uniforms.uHeight.value = this.cityHeight * 2.2;
        uniforms.uLength.value = Math.max(1.2, this.cityHeight * 0.04);
        // Rain falls around what the camera looks at, never over the whole map.
        uniforms.uSpan.value = Math.min(this.cityRadius * 1.2, 600);
        (uniforms.uCenter?.value as Vector3 | undefined)?.set(target.x, 0, target.z);
      }
      animating = true;
    }
    if (moving && preset.clouds > 0.5) {
      for (const cloud of this.clouds) {
        const data = cloud.userData as { angle: number };
        data.angle += delta * 0.01;
      }
      this.layoutClouds();
      animating = true;
    }
    if (moving && preset.lightning) {
      this.nextLightning -= delta;
      if (this.nextLightning <= 0) {
        this.strikeAge = 0;
        // At most one strike every few seconds: far below the 3-flashes-per-second
        // limit for photosensitive viewers (and none at all with reduced motion).
        this.nextLightning = 3 + Math.random() * 6;
      }
      animating = true;
    }
    if (Number.isFinite(this.strikeAge)) {
      // A bright strike followed by a weaker second pulse, gone after ~0.4 s.
      this.strikeAge += delta;
      const age = this.strikeAge;
      const first = age < 0.08 ? 1 - age / 0.08 : 0;
      const second = Math.max(0, 0.7 * (1 - Math.abs(age - 0.22) / 0.1));
      this.flash = Math.min(1, first + second);
      if (age > 0.4) {
        this.strikeAge = Number.POSITIVE_INFINITY;
        this.flash = 0;
      }
      animating = true;
    }
    if (animating) {
      this.apply();
    }
    return animating;
  }
}
