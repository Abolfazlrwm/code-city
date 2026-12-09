import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { createRandom } from '../util/random.ts';

/** A burning roof: its footprint, height and how fiercely it burns (0–1). */
export interface FireSite {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly w: number;
  readonly d: number;
  readonly intensity: number;
  readonly seed: number;
}

const VERTEX = /* glsl */ `
attribute float aSeed;
attribute float aScale;
uniform float uTime;
uniform float uViewport;
varying float vLife;
void main() {
  float life = fract(uTime * (0.45 + aSeed * 0.5) + aSeed * 7.0);
  vec3 p = position;
  p.y += life * aScale * 2.8;
  p.x += sin(uTime * 3.1 + aSeed * 20.0) * 0.3 * aScale * life;
  p.z += cos(uTime * 2.6 + aSeed * 13.0) * 0.3 * aScale * life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aScale * (1.0 - life * 0.55) * 2.4 * uViewport / -mv.z;
  vLife = life;
}
`;

const FRAGMENT = /* glsl */ `
varying float vLife;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float soft = smoothstep(0.5, 0.0, d);
  vec3 color = mix(vec3(1.0, 0.86, 0.4), vec3(1.0, 0.32, 0.05), smoothstep(0.0, 0.6, vLife));
  color = mix(color, vec3(0.3, 0.1, 0.06), smoothstep(0.65, 1.0, vLife));
  float alpha = soft * (1.0 - vLife) * 0.85;
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

/**
 * Flames on the roofs of bug-fix hotspots: soft additive particles that rise,
 * cool from yellow to red and fade, animated entirely in the vertex shader.
 */
export class FireLayer {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private particles = 0;

  constructor() {
    this.points = new Points(
      new BufferGeometry(),
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uViewport: { value: 800 } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.name = 'fire';
    this.points.visible = false;
  }

  get burning(): boolean {
    return this.points.visible;
  }

  /** Replace the set of burning roofs. */
  setSites(sites: readonly FireSite[]): void {
    const counts = sites.map((site) =>
      Math.max(
        6,
        Math.min(48, Math.round(4 + site.intensity * Math.min(site.w * site.d, 90) * 0.45)),
      ),
    );
    const total = counts.reduce((sum, count) => sum + count, 0);
    const positions = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    const scales = new Float32Array(total);
    let offset = 0;
    sites.forEach((site, index) => {
      const random = createRandom(site.seed);
      const scale =
        (0.9 + site.intensity * 1.6) * Math.min(1.6, Math.sqrt(site.w * site.d) / 5 + 0.5);
      for (let i = 0; i < (counts[index] ?? 0); i++) {
        positions.set(
          [
            site.x + (random() - 0.5) * site.w * 0.8,
            site.y + 0.1,
            site.z + (random() - 0.5) * site.d * 0.8,
          ],
          offset * 3,
        );
        seeds[offset] = random();
        scales[offset] = scale * (0.6 + random() * 0.8);
        offset++;
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
    geometry.setAttribute('aScale', new BufferAttribute(scales, 1));
    this.points.geometry.dispose();
    this.points.geometry = geometry;
    this.particles = total;
    this.points.visible = total > 0;
  }

  /** Advance the flames (seconds) and keep sizes right for the viewport (CSS px height). */
  update(time: number, viewportHeight: number): void {
    const uniforms = this.points.material.uniforms as Record<string, { value: number }>;
    if (uniforms.uTime && uniforms.uViewport) {
      uniforms.uTime.value = time;
      uniforms.uViewport.value = viewportHeight;
    }
  }

  setVisible(visible: boolean): void {
    this.points.visible = visible && this.particles > 0;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
