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
import type { Palette, TimeOfDay } from './look.ts';
import type { Light } from './sky.ts';
import { composeLight, groundFor, mixLight, phaseOf, timeAtPhase } from './sky.ts';
import { createRandom } from '../util/random.ts';
import { onMotionChange, reducedMotion } from './motion.ts';
import type { Stage } from './stage.ts';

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

/**
 * How much of a cloud to draw for a camera at `cameraY` (0–1): all of it from
 * below, nothing once the camera is well above the cloud.
 */
export function cloudVisibility(cameraY: number, cloudY: number): number {
  const start = cloudY * 0.9;
  const end = cloudY * 1.5;
  if (cameraY <= start) return 1;
  if (cameraY >= end) return 0;
  const t = (cameraY - start) / (end - start);
  return 1 - t * t * (3 - 2 * t);
}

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
  from: Light;
  to: Light;
  t: number;
}

const colorA = new Color();
const groundColor = new Color();
const gridColor = new Color();
/** Seconds for one automatic day (noon → sunset → night → dawn). */
const DAY_SECONDS = 240;

/**
 * Sky, light and weather effects driven by CI status: sunny for passing
 * builds, a storm with rain and lightning for failing ones, clouds while CI
 * runs and a starry night when there is no CI. Effects animate on the GPU and
 * only keep the render loop busy while something actually moves.
 */
export class WeatherSystem {
  readonly group = new Group();
  /** Called whenever the light changes (windows, street lights, beacons follow it). */
  onLight: ((light: Light) => void) | null = null;

  private readonly stage: Stage;
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly clouds: Sprite[] = [];
  private readonly stars: Points<BufferGeometry, PointsMaterial>;
  private readonly stopFrames: () => void;
  private readonly stopMotion: () => void;
  private mix: Mix;
  private current: Weather = 'clear';
  private timeMode: TimeOfDay = 'auto';
  private palette: Palette = 'standard';
  private phase = phaseOf('sunset');
  private sinceCycleStep = 0;
  private cloudsAllowed = true;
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
        opacity: 0.7,
      };
      // Seen from above (an aerial view, a plan view), clouds would veil the
      // whole city: they thin out as the camera climbs through their layer.
      sprite.onBeforeRender = (_renderer, _scene, camera) => {
        const data = sprite.userData as { opacity: number };
        sprite.material.opacity =
          data.opacity * cloudVisibility(camera.position.y, sprite.position.y);
      };
      this.clouds.push(sprite);
      this.group.add(sprite);
    }

    this.group.add(this.sky, this.rain, this.stars);
    stage.scene.add(this.group);
    const initial = this.target();
    this.mix = { from: initial, to: initial, t: 1 };
    this.apply();
    this.stopFrames = stage.onFrame((delta) => this.tick(delta));
  }

  get weather(): Weather {
    return this.current;
  }

  /** The light being shown (mid-transition values included). */
  get light(): Light {
    return this.blended();
  }

  /** Fit rain and clouds to the city size. */
  setCitySize(radius: number, height: number): void {
    this.cityRadius = Math.max(40, radius);
    this.cityHeight = Math.max(20, height);
    this.stage.setShadowBounds(this.cityRadius * 1.05, Math.max(500, this.cityRadius * 2.5));
    this.layoutClouds();
    this.stage.requestRender();
  }

  setWeather(weather: Weather, animate = true): void {
    this.current = weather;
    this.retarget(animate);
  }

  /** 'auto' runs a slow day/night cycle (paused for reduced motion). */
  setTimeOfDay(mode: TimeOfDay, animate = true): void {
    if (mode === this.timeMode) return;
    this.timeMode = mode;
    if (mode !== 'auto') this.phase = phaseOf(mode);
    this.retarget(animate);
  }

  setPalette(palette: Palette, animate = true): void {
    if (palette === this.palette) return;
    this.palette = palette;
    this.retarget(animate);
  }

  /** Clouds cost fill rate: low quality hides them. */
  setCloudsAllowed(allowed: boolean): void {
    this.cloudsAllowed = allowed;
    this.applyVisibility();
    this.stage.requestRender();
  }

  /** Jump the automatic cycle (e.g. to show a city at dusk on the start screen). */
  setPhase(phase: number): void {
    this.phase = ((phase % 1) + 1) % 1;
    this.retarget(false);
  }

  private target(): Light {
    return composeLight(timeAtPhase(this.phase), this.current, this.palette);
  }

  private retarget(animate: boolean): void {
    this.mix = {
      from: this.blended(),
      to: this.target(),
      t: animate && !this.reducedMotion ? 0 : 1,
    };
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

  private blended(): Light {
    const { from, to, t } = this.mix;
    return mixLight(from, to, t);
  }

  private applyVisibility(): void {
    const target = this.mix.to;
    const moving = this.effects && !this.reducedMotion;
    this.rain.visible = moving && (target.rain > 0 || this.mix.from.rain > 0);
    for (const cloud of this.clouds) {
      cloud.visible =
        this.effects && this.cloudsAllowed && (target.clouds > 0 || this.mix.from.clouds > 0);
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
      scene.fog.color.setHex(preset.fogColor).lerp(colorA.setHex(preset.skyHorizon), 0.35);
    }
    groundFor(this.palette, preset.night, groundColor, gridColor);
    this.stage.setGround(groundColor, gridColor);
    hemiLight.color.setHex(preset.hemiSky);
    hemiLight.groundColor.setHex(preset.hemiGround);
    hemiLight.intensity = preset.hemiIntensity + this.flash * 2.2;
    sunLight.color.setHex(preset.sunColor);
    sunLight.intensity = preset.sunIntensity;
    const elevation = preset.sunElevation;
    const azimuth = preset.sunAzimuth;
    sunLight.position.set(
      Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(azimuth) * Math.cos(elevation),
    );
    sunLight.position.multiplyScalar(Math.max(500, this.cityRadius * 2.5));

    const rainUniforms = this.rain.material.uniforms as Record<string, { value: unknown }>;
    if (rainUniforms.uOpacity) {
      rainUniforms.uOpacity.value = 0.4 * preset.rain;
    }
    this.stars.material.opacity = 0.85 * preset.stars;
    this.stars.visible = preset.stars > 0.01;
    for (const cloud of this.clouds) {
      cloud.material.color.setHex(preset.cloudColor);
      (cloud.userData as { opacity: number }).opacity = 0.75 * preset.clouds;
      cloud.material.opacity = 0.75 * preset.clouds;
    }
    this.onLight?.(preset);
    this.stage.requestRender();
  }

  private tick(delta: number): boolean {
    let animating = false;
    // The day advances in small steps a few times per second: the scene only
    // re-renders on those steps instead of every frame.
    if (this.timeMode === 'auto' && !this.reducedMotion) {
      this.phase = (this.phase + delta / DAY_SECONDS) % 1;
      this.sinceCycleStep += delta;
      if (this.sinceCycleStep >= 0.25 && this.mix.t >= 1) {
        this.sinceCycleStep = 0;
        const next = this.target();
        this.mix = { from: next, to: next, t: 1 };
        animating = true;
      }
    }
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
