import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshStandardMaterial,
  Points,
  ShaderMaterial,
  Vector2,
} from 'three';
import type { Camera, WebGLRenderer } from 'three';
import type { CityLayout } from '../layout/cityLayout.ts';
import { DEFAULT_LAYOUT } from '../layout/cityLayout.ts';
import type { CityModel } from '../model/cityModel.ts';
import type { DistrictKind } from '../model/districtKinds.ts';
import { createRandom } from '../util/random.ts';
import type { Palette } from './look.ts';

const LAMP_SPACING = 5;
const MAX_LAMPS = 6000;
const MAX_TREES = 3200;
const MAX_ROOF_UNITS = 3500;
const ANTENNAS = 14;

const LAMP_VERTEX = /* glsl */ `
attribute vec3 color;
uniform float uScale;
uniform float uSize;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uScale / max(0.1, -mv.z), 1.5, 56.0);
  vColor = color;
}
`;

const LAMP_FRAGMENT = /* glsl */ `
uniform float uIntensity;
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float glow = exp(-r * 7.0) * 1.3 + 0.18 * (1.0 - r);
  gl_FragColor = vec4(vColor * glow * uIntensity, 1.0);
}
`;

function lightPoints(size: number): Points<BufferGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    uniforms: { uScale: { value: 400 }, uSize: { value: size }, uIntensity: { value: 0 } },
    vertexShader: LAMP_VERTEX,
    fragmentShader: LAMP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(new BufferGeometry(), material);
  points.frustumCulled = false;
  const pixels = new Vector2();
  points.onBeforeRender = (renderer: WebGLRenderer, _scene, camera: Camera) => {
    renderer.getDrawingBufferSize(pixels);
    // Pixels per world unit at distance 1: viewport height / (2 tan(fov / 2)).
    const scale = (pixels.y * camera.projectionMatrix.elements[5]) / 2;
    (points.material.uniforms.uScale as { value: number }).value = scale;
  };
  return points;
}

const LAMP_TINT: Readonly<Record<Palette, readonly [number, number]>> = {
  standard: [0xffc477, 0xffd9a0],
  realistic: [0xffa95a, 0xffb36b],
  minimal: [0xfff2dd, 0xfff2dd],
  neon: [0x3cf2ff, 0xff3fd1],
  wireframe: [0x6fe3ff, 0x6fe3ff],
};

const LANE_COLOR: Readonly<Record<Palette, readonly [number, number]>> = {
  standard: [0x8d9fb0, 0.22],
  realistic: [0xd8d2c2, 0.3],
  minimal: [0x9aa3ad, 0.35],
  neon: [0x2ee6ff, 0.55],
  wireframe: [0x3fc7ff, 0.5],
};

const matrix = new Matrix4();
const tint = new Color();

export interface RoofInput {
  readonly heightOf: (id: number) => number;
  /** 0 plain block, 1 setback, 2 crown (same rule as the building shader). */
  readonly styleOf: (id: number, width: number, depth: number, height: number) => number;
}

/**
 * Everything that makes the blocks read as a city without encoding data:
 * street lamps and lane lines along every district edge, trees in parks
 * and around the city, rooftop plant and antennas with aviation lights on
 * the tallest towers. A constant number of draw calls whatever the size.
 */
export class CityDressing {
  readonly group = new Group();
  private readonly layout: CityLayout;
  private readonly model: CityModel;
  private readonly lamps = lightPoints(1.15);
  private readonly beacons = lightPoints(1.6);
  private readonly lanes: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly trees: InstancedMesh<ConeGeometry, MeshStandardMaterial>;
  private readonly units: InstancedMesh<BoxGeometry, MeshStandardMaterial>;
  private readonly antennas: InstancedMesh<BoxGeometry, MeshStandardMaterial>;
  private lampCount = 0;
  private palette: Palette = 'standard';
  private night = 0;
  private streets = true;
  private roofs = true;

  constructor(model: CityModel, layout: CityLayout, kinds: readonly DistrictKind[]) {
    this.model = model;
    this.layout = layout;
    this.lanes = this.buildLanes();
    this.buildLamps();
    this.trees = this.buildTrees(kinds);
    const metal = new MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.55, metalness: 0.35 });
    this.units = new InstancedMesh(
      new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      metal,
      MAX_ROOF_UNITS,
    );
    this.units.count = 0;
    this.antennas = new InstancedMesh(
      new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new MeshStandardMaterial({ color: 0xc9d1da, roughness: 0.4, metalness: 0.6 }),
      ANTENNAS,
    );
    this.antennas.count = 0;
    for (const mesh of [this.units, this.antennas, this.trees]) {
      mesh.castShadow = true;
      mesh.frustumCulled = false;
    }
    this.lamps.name = 'street-lamps';
    this.beacons.name = 'aviation-lights';
    this.group.add(this.lanes, this.lamps, this.trees, this.units, this.antennas, this.beacons);
    this.setPalette('standard');
  }

  /** Lamps on district edges, shallow districts (main avenues) first. */
  private buildLamps(): void {
    const { districts } = this.layout;
    const order = districts
      .map((_, i) => i)
      .sort((a, b) => (districts[a]?.depth ?? 0) - (districts[b]?.depth ?? 0));
    const positions: number[] = [];
    const colors: number[] = [];
    const random = createRandom(97);
    for (const index of order) {
      const district = districts[index];
      if (!district) continue;
      const parent = districts[district.parent];
      const y = (parent ? parent.topY : 0) + 0.9;
      const out = index === 0 ? 0.9 : DEFAULT_LAYOUT.padding * 0.24;
      const x0 = district.x - out;
      const z0 = district.z - out;
      const x1 = district.x + district.w + out;
      const z1 = district.z + district.d + out;
      const edges: [number, number, number, number][] = [
        [x0, z0, x1, z0],
        [x1, z0, x1, z1],
        [x1, z1, x0, z1],
        [x0, z1, x0, z0],
      ];
      for (const [ax, az, bx, bz] of edges) {
        const length = Math.hypot(bx - ax, bz - az);
        const count = Math.max(1, Math.floor(length / LAMP_SPACING));
        for (let i = 0; i < count && positions.length / 3 < MAX_LAMPS; i++) {
          const t = (i + 0.5) / count;
          positions.push(ax + (bx - ax) * t, y, az + (bz - az) * t);
          colors.push(random());
        }
      }
      if (positions.length / 3 >= MAX_LAMPS) break;
    }
    this.lampCount = positions.length / 3;
    this.lamps.geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(positions), 3),
    );
    // Store a per-lamp variation; real colors are written per palette.
    this.lamps.geometry.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(this.lampCount * 3), 3),
    );
    this.lamps.userData = { variation: colors };
  }

  private buildLanes(): LineSegments<BufferGeometry, LineBasicMaterial> {
    const vertices: number[] = [];
    const { districts } = this.layout;
    districts.forEach((district, index) => {
      if (index === 0) return;
      const parent = districts[district.parent];
      const y = (parent ? parent.topY : 0) + 0.03;
      const out = DEFAULT_LAYOUT.padding * 0.5;
      const x0 = district.x - out;
      const z0 = district.z - out;
      const x1 = district.x + district.w + out;
      const z1 = district.z + district.d + out;
      vertices.push(
        x0,
        y,
        z0,
        x1,
        y,
        z0,
        x1,
        y,
        z0,
        x1,
        y,
        z1,
        x1,
        y,
        z1,
        x0,
        y,
        z1,
        x0,
        y,
        z1,
        x0,
        y,
        z0,
      );
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
    const lanes = new LineSegments(
      geometry,
      new LineBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.25 }),
    );
    lanes.name = 'lanes';
    return lanes;
  }

  private buildTrees(
    kinds: readonly DistrictKind[],
  ): InstancedMesh<ConeGeometry, MeshStandardMaterial> {
    const spots: [x: number, y: number, z: number, size: number][] = [];
    const random = createRandom(41);
    // Parks: one tree in a corner of every lot of a documentation district.
    for (const lot of this.layout.lots) {
      if (kinds[lot.district] !== 'park' || spots.length >= MAX_TREES) continue;
      const gap = Math.min(0.8, Math.max(0.16, Math.max(lot.w, lot.d) * 0.12));
      spots.push([
        lot.cx + lot.w / 2 + gap * 0.6,
        lot.baseY,
        lot.cz + lot.d / 2 + gap * 0.6,
        gap * 1.6,
      ]);
    }
    // A tree line around the outer boulevard gives the city a sense of scale.
    const root = this.layout.districts[0];
    if (root) {
      const out = 2.6;
      const x0 = root.x - out;
      const z0 = root.z - out;
      const side = root.w + out * 2;
      const count = Math.min(MAX_TREES - spots.length, Math.floor((side * 4) / 3.4));
      for (let i = 0; i < count; i++) {
        const along = (i / count) * side * 4;
        const edge = Math.floor(along / side);
        const t = along - edge * side;
        const x = edge === 0 ? x0 + t : edge === 1 ? x0 + side : edge === 2 ? x0 + side - t : x0;
        const z = edge === 0 ? z0 : edge === 1 ? z0 + t : edge === 2 ? z0 + side : z0 + side - t;
        spots.push([
          x + (random() - 0.5) * 0.8,
          0,
          z + (random() - 0.5) * 0.8,
          0.9 + random() * 0.7,
        ]);
      }
    }
    const geometry = new ConeGeometry(0.5, 1.6, 7).translate(0, 0.8, 0);
    const trees = new InstancedMesh(
      geometry,
      new MeshStandardMaterial({ roughness: 0.9, metalness: 0 }),
      Math.max(1, spots.length),
    );
    trees.count = spots.length;
    spots.forEach(([x, y, z, size], i) => {
      matrix.makeScale(size, size * (0.9 + random() * 0.5), size).setPosition(x, y, z);
      trees.setMatrixAt(i, matrix);
      trees.setColorAt(i, tint.setHSL(0.3 + random() * 0.08, 0.42, 0.24 + random() * 0.1));
    });
    trees.name = 'trees';
    return trees;
  }

  /** Antennas on the tallest towers and plant on wide flat roofs. */
  updateRoofs(input: RoofInput): void {
    const { lots, lotByFile } = this.layout;
    const tall: { id: number; height: number }[] = [];
    let units = 0;
    for (const building of this.model.buildings) {
      const lot = lots[lotByFile[building.id] ?? -1];
      const height = input.heightOf(building.id);
      if (!lot || height <= 0 || !building.atHead) continue;
      const style = input.styleOf(building.id, lot.w, lot.d, height);
      if (height / Math.max(lot.w, lot.d) > 1.6) tall.push({ id: building.id, height });
      const short = Math.min(lot.w, lot.d);
      if (style === 0 && short >= 2.2 && height >= 1.5 && units < MAX_ROOF_UNITS) {
        const seed = ((building.id * 2654435761) % 1000) / 1000;
        const w = lot.w * (0.18 + seed * 0.12);
        const d = lot.d * (0.16 + (1 - seed) * 0.12);
        const h = Math.min(1.3, 0.35 + short * 0.08);
        const x = lot.cx + (seed - 0.5) * lot.w * 0.35;
        const z = lot.cz + (0.5 - seed) * lot.d * 0.3;
        matrix.makeScale(w, h, d).setPosition(x, lot.baseY + height, z);
        this.units.setMatrixAt(units++, matrix);
      }
    }
    this.units.count = units;
    this.units.instanceMatrix.needsUpdate = true;

    tall.sort((a, b) => b.height - a.height);
    const beacons: number[] = [];
    tall.slice(0, ANTENNAS).forEach(({ id, height }, i) => {
      const lot = lots[lotByFile[id] ?? -1];
      if (!lot) return;
      const width = Math.min(0.6, Math.max(0.1, Math.min(lot.w, lot.d) * 0.07));
      const mast = Math.min(22, Math.max(1.5, height * 0.14));
      const top = lot.baseY + height;
      matrix.makeScale(width, mast, width).setPosition(lot.cx, top, lot.cz);
      this.antennas.setMatrixAt(i, matrix);
      beacons.push(lot.cx, top + mast, lot.cz);
    });
    this.antennas.count = beacons.length / 3;
    this.antennas.instanceMatrix.needsUpdate = true;
    this.beacons.geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(beacons), 3),
    );
    const red = new Float32Array(beacons.length);
    for (let i = 0; i < red.length; i += 3) red.set([1, 0.12, 0.08], i);
    this.beacons.geometry.setAttribute('color', new BufferAttribute(red, 3));
    this.applyVisibility();
  }

  setPalette(palette: Palette): void {
    this.palette = palette;
    const [warm, cool] = LAMP_TINT[palette];
    const variation = (this.lamps.userData as { variation?: number[] }).variation ?? [];
    const color = this.lamps.geometry.getAttribute('color') as BufferAttribute | undefined;
    if (color) {
      for (let i = 0; i < this.lampCount; i++) {
        tint.setHex((variation[i] ?? 0) < 0.5 ? warm : cool);
        color.setXYZ(i, tint.r, tint.g, tint.b);
      }
      color.needsUpdate = true;
    }
    const [lane, opacity] = LANE_COLOR[palette];
    this.lanes.material.color.setHex(lane);
    this.lanes.material.opacity = opacity;
    this.lanes.material.blending =
      palette === 'neon' || palette === 'wireframe' ? AdditiveBlending : 1;
    this.lanes.material.needsUpdate = true;
    const unit = palette === 'minimal' ? 0xd6d2ca : palette === 'neon' ? 0x15121f : 0x9aa3ad;
    this.units.material.color.setHex(unit);
    this.antennas.material.color.setHex(palette === 'neon' ? 0x2a2440 : 0xc9d1da);
    this.trees.material.color.setHex(
      palette === 'minimal' ? 0xd9e0d2 : palette === 'neon' ? 0x0b3b3f : 0xffffff,
    );
    this.applyVisibility();
  }

  /** Lamps glow from dusk; aviation lights only at night. */
  setNight(night: number): void {
    this.night = night;
    const lamp = this.palette === 'neon' ? 0.35 + night : Math.max(0, night * 1.25 - 0.15);
    (this.lamps.material.uniforms.uIntensity as { value: number }).value = lamp;
    (this.beacons.material.uniforms.uIntensity as { value: number }).value =
      Math.max(0, night - 0.2) * 1.4;
    this.applyVisibility();
  }

  setStreetsVisible(visible: boolean): void {
    this.streets = visible;
    this.applyVisibility();
  }

  /** Roof dressing follows today's heights; it is hidden while history replays. */
  setRoofsVisible(visible: boolean): void {
    this.roofs = visible;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const wire = this.palette === 'wireframe';
    const lampOn = this.palette === 'neon' ? true : this.night > 0.16;
    this.lamps.visible = this.streets && lampOn && this.lampCount > 0;
    this.lanes.visible = this.streets;
    this.trees.visible = this.streets && !wire && this.trees.count > 0;
    this.units.visible = this.roofs && !wire && this.units.count > 0;
    this.antennas.visible = this.roofs && this.antennas.count > 0;
    this.beacons.visible = this.roofs && this.night > 0.25 && this.antennas.count > 0;
  }

  dispose(): void {
    for (const object of [this.lamps, this.beacons, this.lanes]) {
      object.geometry.dispose();
      object.material.dispose();
    }
    for (const mesh of [this.trees, this.units, this.antennas]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }
}
