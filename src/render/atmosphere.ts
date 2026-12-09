import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial,
  Vector2,
} from 'three';
import { createRandom } from '../util/random.ts';
import type { Light } from './sky.ts';
import type { Stage } from './stage.ts';

const MAX_MOTES = 900;

const VERTEX = /* glsl */ `
attribute float aPhase;
uniform float uTime;
uniform float uScale;
uniform vec3 uBox;
varying float vFade;
void main() {
  // Unit-cube positions drift on slow loops and rise through the box.
  float t = uTime * (0.03 + aPhase * 0.03);
  vec3 p = position;
  p.x += sin(t * 6.2832 + aPhase * 40.0) * 0.03;
  p.z += cos(t * 6.2832 + aPhase * 23.0) * 0.03;
  p.y = fract(p.y + t * 0.35);
  vFade = sin(p.y * 3.1416);
  vec4 mv = modelViewMatrix * vec4((p - vec3(0.5, 0.0, 0.5)) * uBox, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(0.5 * uScale / max(0.1, -mv.z), 1.0, 6.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying float vFade;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  gl_FragColor = vec4(uColor * exp(-r * 4.0) * vFade * uIntensity, 1.0);
}
`;

/**
 * Slowly drifting light motes in the air over the city: dust by day, warm
 * sparks at dusk and night. Decorative only. Animates at about 30 frames
 * per second, and not at all for reduced motion or low quality.
 */
export class Atmosphere {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly stage: Stage;
  private enabled = false;
  private time = 0;
  private skip = false;

  constructor(stage: Stage) {
    this.stage = stage;
    const random = createRandom(2718);
    const positions = new Float32Array(MAX_MOTES * 3);
    const phases = new Float32Array(MAX_MOTES);
    for (let i = 0; i < MAX_MOTES; i++) {
      positions.set([random(), random(), random()], i * 3);
      phases[i] = random();
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new BufferAttribute(phases, 1));
    const material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 400 },
        uBox: { value: [200, 60, 200] },
        uColor: { value: [1, 0.8, 0.55] },
        uIntensity: { value: 0.6 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.name = 'atmosphere';
    const pixels = new Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(pixels);
      this.uniform('uScale').value = (pixels.y * camera.projectionMatrix.elements[5]) / 2;
    };
    stage.scene.add(this.points);
  }

  private uniform(name: string): { value: unknown } {
    return this.points.material.uniforms[name] as { value: unknown };
  }

  /** How many motes (0 turns the layer off). */
  setCount(count: number): void {
    this.points.geometry.setDrawRange(0, Math.min(MAX_MOTES, count));
    this.update();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.update();
  }

  setCitySize(radius: number, height: number): void {
    this.uniform('uBox').value = [radius * 1.6, Math.max(30, height * 1.3), radius * 1.6];
  }

  setLight(light: Light): void {
    const warm = Math.min(1, light.night * 1.4);
    this.uniform('uColor').value = [1, 0.92 - warm * 0.25, 0.8 - warm * 0.45];
    this.uniform('uIntensity').value = 0.25 + warm * 0.55;
  }

  /** Advance the drift; returns whether a frame should be drawn. */
  tick(delta: number, reduced: boolean): boolean {
    if (!this.points.visible || reduced) return false;
    this.time += delta;
    this.skip = !this.skip;
    if (this.skip) return false;
    this.uniform('uTime').value = this.time;
    return true;
  }

  private update(): void {
    this.points.visible = this.enabled && this.points.geometry.drawRange.count > 0;
    this.stage.requestRender();
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
