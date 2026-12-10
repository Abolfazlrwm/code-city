import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  EdgesGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import type { Ray, BufferGeometry, MeshDepthMaterial } from 'three';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import type { HeightScale } from '../model/metrics.ts';
import { DORMANT_GLOW } from '../model/glow.ts';
import { buildingHeight } from '../model/metrics.ts';
import { hashString } from '../util/random.ts';
import type { DistrictKind } from '../model/districtKinds.ts';
import { classifyDistricts } from '../model/districtKinds.ts';
import type { BuildingUniforms } from './buildingMaterial.ts';
import {
  createBuildingMaterial,
  PALETTE_INDEX,
  towerGeometry,
  towerStyle,
} from './buildingMaterial.ts';
import { CityDressing } from './cityDressing.ts';
import type { Palette } from './look.ts';
import { buildingColor, districtColor } from './colors.ts';
import { RuinsLayer } from './ruins.ts';
import { BoxPicker } from './picking.ts';

export type PickTarget =
  | { readonly kind: 'building'; readonly building: Building; readonly point: Vector3 }
  | { readonly kind: 'district'; readonly index: number; readonly point: Vector3 };

export interface Box3Like {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

const matrix = new Matrix4();
const color = new Color();
const HIGHLIGHT = new Color(0xffffff);
/** What buildings outside a spotlight fade towards: dark, cool and quiet. */
const FADED = new Color(0x1c242c);
const FADE_AMOUNT = 0.78;

/**
 * The 3D city for one repository: every building in a single InstancedMesh,
 * every district platform in another, so the draw-call count stays constant
 * no matter how many files the repository has.
 */
export class CityView {
  readonly group = new Group();
  readonly model: CityModel;
  readonly layout: CityLayout;

  private readonly buildingMesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly districtMesh: InstancedMesh<BoxGeometry, MeshStandardMaterial>;
  private readonly picker: BoxPicker;
  private readonly baseColors: Float32Array;
  private readonly heights: Float32Array;
  private readonly hoverOutline: LineSegments<EdgesGeometry, LineBasicMaterial>;
  private readonly selectOutline: LineSegments<EdgesGeometry, LineBasicMaterial>;
  private readonly glow: InstancedBufferAttribute;
  private readonly decay: InstancedBufferAttribute;
  private readonly fire: InstancedBufferAttribute;
  private readonly uniforms: BuildingUniforms;
  private readonly depthMaterial: MeshDepthMaterial;
  /** Park, plaza or ordinary block per district. */
  readonly kinds: readonly DistrictKind[];
  private readonly ruins: RuinsLayer;
  private readonly dressing: CityDressing;
  private readonly seeds: Float32Array;
  private readonly glowLevels: Float32Array;
  private heightScale: HeightScale;
  private timeState: {
    lines: Float32Array;
    presence: Float32Array;
    ruined: Uint8Array | null;
  } | null = null;
  private districtVisibilityKey = '';
  private hovered = -1;
  private selected = -1;
  /** Per-building colours of an architecture lens (RGB triples), or null for language colours. */
  private lens: Float32Array | null = null;
  /** Buildings kept in full colour while the rest fade; null when nothing is singled out. */
  private spotlight: Uint8Array | null = null;

  constructor(model: CityModel, layout: CityLayout, heightScale: HeightScale) {
    this.model = model;
    this.layout = layout;
    this.heightScale = heightScale;
    const buildings = model.buildings;
    const districts = layout.districts;

    const unitBox = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const buildingGeometry = towerGeometry();
    const glow = new Float32Array(Math.max(1, buildings.length));
    const seeds = new Float32Array(Math.max(1, buildings.length));
    for (const building of buildings) {
      // Binary files are warehouses: no windows at all.
      glow[building.id] = building.language.category === 'binary' ? -1 : DORMANT_GLOW;
      seeds[building.id] = (hashString(building.path) % 4096) / 4096;
    }
    this.seeds = seeds;
    this.glowLevels = glow;
    this.glow = new InstancedBufferAttribute(glow, 1);
    this.decay = new InstancedBufferAttribute(new Float32Array(Math.max(1, buildings.length)), 1);
    this.fire = new InstancedBufferAttribute(new Float32Array(Math.max(1, buildings.length)), 1);
    buildingGeometry.setAttribute('aGlow', this.glow);
    buildingGeometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1));
    buildingGeometry.setAttribute('aDecay', this.decay);
    buildingGeometry.setAttribute('aFire', this.fire);
    const { material, depthMaterial, uniforms } = createBuildingMaterial();
    this.uniforms = uniforms;
    this.depthMaterial = depthMaterial;
    this.buildingMesh = new InstancedMesh(
      buildingGeometry,
      material,
      Math.max(1, buildings.length),
    );
    this.buildingMesh.count = buildings.length;
    this.buildingMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Heights change every frame during time travel; the city is one object
    // that is nearly always in view, so per-frame culling bounds are not worth it.
    this.buildingMesh.frustumCulled = false;
    this.buildingMesh.name = 'buildings';
    this.buildingMesh.customDepthMaterial = depthMaterial;
    this.buildingMesh.castShadow = true;
    this.buildingMesh.receiveShadow = true;

    this.districtMesh = new InstancedMesh(
      unitBox,
      new MeshStandardMaterial({ roughness: 0.95, metalness: 0 }),
      Math.max(1, districts.length),
    );
    this.districtMesh.count = districts.length;
    this.districtMesh.name = 'districts';
    this.districtMesh.receiveShadow = true;
    this.kinds = classifyDistricts(model, layout);

    // Pick boxes: buildings first, then districts.
    const boxes = new Float32Array((buildings.length + districts.length) * 6);
    this.baseColors = new Float32Array(buildings.length * 3);
    this.heights = new Float32Array(buildings.length);

    buildings.forEach((building) => {
      buildingColor(building.language.color, building.path, color);
      color.toArray(this.baseColors, building.id * 3);
      this.buildingMesh.setColorAt(building.id, color);
    });

    districts.forEach((district, index) => {
      matrix.makeScale(district.w, district.topY - district.baseY, district.d);
      matrix.setPosition(district.x + district.w / 2, district.baseY, district.z + district.d / 2);
      this.districtMesh.setMatrixAt(index, matrix);
      this.districtMesh.setColorAt(index, districtColor(district.depth, color, this.kinds[index]));
      boxes.set(
        [
          district.x,
          district.baseY,
          district.z,
          district.x + district.w,
          district.topY,
          district.z + district.d,
        ],
        (buildings.length + index) * 6,
      );
    });

    const outlineGeometry = new EdgesGeometry(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    this.hoverOutline = new LineSegments(
      outlineGeometry,
      new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }),
    );
    this.selectOutline = new LineSegments(
      outlineGeometry.clone(),
      new LineBasicMaterial({ color: 0xffd27a }),
    );
    this.hoverOutline.visible = false;
    this.selectOutline.visible = false;
    this.ruins = new RuinsLayer(model, layout);
    this.dressing = new CityDressing(model, layout, this.kinds);

    this.picker = new BoxPicker(this.writeBuildingBoxes(boxes));
    this.applyHeights();
    this.districtMesh.computeBoundingSphere();

    this.group.add(
      this.districtMesh,
      this.buildingMesh,
      this.ruins.mesh,
      this.dressing.group,
      this.hoverOutline,
      this.selectOutline,
    );
  }

  /** The roof centre of the tallest building (local units), or null for an empty city. */
  tallestTop(): { x: number; y: number; z: number } | null {
    let tallest = -1;
    let id = -1;
    for (const [index, height] of this.heights.entries()) {
      if (height > tallest) {
        tallest = height;
        id = index;
      }
    }
    const box = id < 0 ? null : this.buildingBox(id);
    return box ? { x: (box.minX + box.maxX) / 2, y: box.maxY, z: (box.minZ + box.maxZ) / 2 } : null;
  }

  /** Radius of a sphere containing the whole city (for camera framing). */
  get radius(): number {
    let tallest = 0;
    for (const height of this.heights) {
      tallest = Math.max(tallest, height);
    }
    return Math.hypot(this.layout.size / 2, this.layout.size / 2, tallest);
  }

  get currentHeightScale(): HeightScale {
    return this.heightScale;
  }

  /** Current height of a building in world units. */
  heightOf(id: number): number {
    return this.heights[id] ?? 0;
  }

  /** Share of lit windows per building (negative = no windows). */
  setGlow(levelFor: (building: Building) => number): void {
    const array = this.glow.array as Float32Array;
    for (const building of this.model.buildings) {
      array[building.id] = building.language.category === 'binary' ? -1 : levelFor(building);
    }
    this.glow.needsUpdate = true;
  }

  /** Overall window brightness (weather and time of day dim or boost it). */
  setWindowIntensity(intensity: number): void {
    this.uniforms.uWindowIntensity.value = intensity;
  }

  /** Visual style: shader branch, platform paving and shadow casting. */
  setPalette(palette: Palette): void {
    this.uniforms.uPalette.value = PALETTE_INDEX[palette];
    this.layout.districts.forEach((district, index) => {
      this.districtMesh.setColorAt(
        index,
        districtColor(district.depth, color, this.kinds[index], palette),
      );
    });
    if (this.districtMesh.instanceColor) this.districtMesh.instanceColor.needsUpdate = true;
    // Edges-only towers would cast solid shadows.
    this.buildingMesh.castShadow = palette !== 'wireframe';
    this.dressing.setPalette(palette);
  }

  /** Street lamps, lane lines and trees. */
  setStreetsVisible(visible: boolean): void {
    this.dressing.setStreetsVisible(visible);
  }

  /** 0 by day, 1 at night (neon outlines and glass follow it). */
  setNight(night: number): void {
    this.uniforms.uNight.value = night;
    this.dressing.setNight(night);
  }

  /** Abandoned look per building (0 = cared for, 1 = untouched for a long time). */
  setDecay(levelFor: (building: Building) => number): void {
    const array = this.decay.array as Float32Array;
    for (const building of this.model.buildings) {
      array[building.id] = levelFor(building);
    }
    this.decay.needsUpdate = true;
  }

  /** Fire on the top floors per building (0 = none, 1 = blazing). */
  setFire(levelFor: (building: Building) => number): void {
    const array = this.fire.array as Float32Array;
    for (const building of this.model.buildings) {
      array[building.id] = levelFor(building);
    }
    this.fire.needsUpdate = true;
  }

  /** Shader clock in seconds (fire flicker). */
  setTime(seconds: number): void {
    this.uniforms.uTime.value = seconds;
  }

  /** Is this building currently drawn as rubble? */
  isRuin(id: number): boolean {
    return (this.heights[id] ?? 0) <= 0 && this.ruinVisible(id);
  }

  setHeightScale(scale: HeightScale): void {
    this.heightScale = scale;
    this.applyHeights();
  }

  /** Recompute heights after line counts changed (e.g. exact counts arrived). */
  refreshHeights(): void {
    this.applyHeights();
  }

  buildingBox(id: number): Box3Like | null {
    const lot = this.layout.lots[this.layout.lotByFile[id] ?? -1];
    if (!lot) {
      return null;
    }
    return {
      minX: lot.cx - lot.w / 2,
      minY: lot.baseY,
      minZ: lot.cz - lot.d / 2,
      maxX: lot.cx + lot.w / 2,
      maxY: lot.baseY + (this.heights[id] ?? 0),
      maxZ: lot.cz + lot.d / 2,
    };
  }

  pick(ray: Ray): PickTarget | null {
    const hit = this.picker.raycast(ray.origin, ray.direction);
    if (!hit) {
      return null;
    }
    const point = ray.at(hit.distance, new Vector3());
    const buildingCount = this.model.buildings.length;
    if (hit.index < buildingCount) {
      const building = this.model.buildings[hit.index];
      return building ? { kind: 'building', building, point } : null;
    }
    return { kind: 'district', index: hit.index - buildingCount, point };
  }

  setHovered(id: number | null): void {
    const next = id ?? -1;
    if (next === this.hovered) {
      return;
    }
    const previous = this.hovered;
    this.hovered = next;
    this.paint(previous);
    this.paint(next);
    this.placeOutline(this.hoverOutline, next, 0.15);
  }

  setSelected(id: number | null): void {
    this.selected = id ?? -1;
    this.placeOutline(this.selectOutline, this.selected, 0.3);
  }

  /**
   * Colour every building by an architecture lens (RGB triples per building
   * id, 0–1) instead of its language; null restores the language colours.
   */
  setLens(colors: Float32Array | null): void {
    this.lens = colors && colors.length >= this.model.buildings.length * 3 ? colors : null;
    this.repaint();
  }

  /** Keep these buildings in full colour and fade the rest (null shows everything again). */
  setSpotlight(ids: Iterable<number> | null): void {
    if (ids === null) {
      this.spotlight = null;
    } else {
      const marks = new Uint8Array(this.model.buildings.length);
      for (const id of ids) {
        if (id >= 0 && id < marks.length) marks[id] = 1;
      }
      this.spotlight = marks;
    }
    this.repaint();
  }

  /** Bounding box around several buildings (null when none of them stands). */
  boxOf(ids: Iterable<number>): Box3Like | null {
    let union: Box3Like | null = null;
    for (const id of ids) {
      const box = this.buildingBox(id);
      if (!box) continue;
      if (!union) {
        union = { ...box };
        continue;
      }
      union.minX = Math.min(union.minX, box.minX);
      union.minY = Math.min(union.minY, box.minY);
      union.minZ = Math.min(union.minZ, box.minZ);
      union.maxX = Math.max(union.maxX, box.maxX);
      union.maxY = Math.max(union.maxY, box.maxY);
      union.maxZ = Math.max(union.maxZ, box.maxZ);
    }
    return union;
  }

  /** Use the existing selection outline to trace a tour district's platform. */
  markDistrict(index: number): void {
    const district = this.layout.districts[index];
    if (!district) return;
    this.selectOutline.visible = true;
    this.selectOutline.position.set(
      district.x + district.w / 2,
      district.topY + 0.06,
      district.z + district.d / 2,
    );
    this.selectOutline.scale.set(district.w, 0.18, district.d);
  }

  dispose(): void {
    this.buildingMesh.geometry.dispose();
    this.buildingMesh.material.dispose();
    this.depthMaterial.dispose();
    this.buildingMesh.dispose();
    this.districtMesh.geometry.dispose();
    this.districtMesh.material.dispose();
    this.districtMesh.dispose();
    for (const outline of [this.hoverOutline, this.selectOutline]) {
      outline.geometry.dispose();
      outline.material.dispose();
    }
    this.ruins.dispose();
    this.dressing.dispose();
    this.group.removeFromParent();
  }

  private writeBuildingBoxes(boxes: Float32Array): Float32Array {
    for (const building of this.model.buildings) {
      const lot = this.layout.lots[this.layout.lotByFile[building.id] ?? -1];
      if (!lot) {
        continue;
      }
      boxes.set(
        [
          lot.cx - lot.w / 2,
          lot.baseY,
          lot.cz - lot.d / 2,
          lot.cx + lot.w / 2,
          lot.baseY,
          lot.cz + lot.d / 2,
        ],
        building.id * 6,
      );
    }
    return boxes;
  }

  /**
   * Draw every building from an explicit state instead of the model (time
   * travel): `presence` 0–1 scales the height so buildings rise and sink;
   * absent buildings are hidden and cannot be picked.
   */
  setTimeState(lines: Float32Array, presence: Float32Array, ruined?: Uint8Array): void {
    this.timeState = { lines, presence, ruined: ruined ?? null };
    this.applyHeights();
  }

  /** Go back to drawing the model's current line counts. */
  clearTimeState(): void {
    this.timeState = null;
    this.applyHeights();
  }

  /** Ruins show deleted files: today for files gone from the head, or as history dictates. */
  private ruinVisible(id: number): boolean {
    const state = this.timeState;
    if (state) {
      return state.ruined?.[id] === 1;
    }
    return this.model.buildings[id]?.atHead === false;
  }

  /**
   * Hide district platforms that have no standing building (e.g. a folder that
   * does not exist yet at this point of history). Parents of visible
   * districts stay visible. Matrices are only rewritten when the set changes.
   */
  private updateDistrictVisibility(): void {
    const occupied = new Uint8Array(this.layout.districts.length);
    for (const building of this.model.buildings) {
      if ((this.heights[building.id] ?? 0) <= 0 && !this.ruinVisible(building.id)) {
        continue;
      }
      let district = this.layout.lots[this.layout.lotByFile[building.id] ?? -1]?.district ?? -1;
      while (district >= 0 && occupied[district] === 0) {
        occupied[district] = 1;
        district = this.layout.districts[district]?.parent ?? -1;
      }
    }
    occupied[0] = 1; // the city's base always stays
    const key = occupied.join('');
    if (key === this.districtVisibilityKey) {
      return;
    }
    this.districtVisibilityKey = key;
    this.layout.districts.forEach((district, index) => {
      const visible = occupied[index] === 1;
      matrix.makeScale(
        visible ? district.w : 0,
        visible ? district.topY - district.baseY : 0,
        visible ? district.d : 0,
      );
      matrix.setPosition(district.x + district.w / 2, district.baseY, district.z + district.d / 2);
      this.districtMesh.setMatrixAt(index, matrix);
      // Hidden platforms must not catch the pointer either.
      const box = this.model.buildings.length + index;
      if (visible) {
        this.picker.setHeight(box, district.baseY, district.topY);
      } else {
        this.picker.setHeight(box, -1e6, -1e6);
      }
    });
    this.districtMesh.instanceMatrix.needsUpdate = true;
  }

  private applyHeights(): void {
    const state = this.timeState;
    for (const building of this.model.buildings) {
      const lot = this.layout.lots[this.layout.lotByFile[building.id] ?? -1];
      if (!lot) {
        continue;
      }
      const lines = state ? (state.lines[building.id] ?? 0) : building.lines;
      const presence = state ? (state.presence[building.id] ?? 0) : building.atHead ? 1 : 0;
      const height =
        presence < 0.002
          ? 0
          : buildingHeight(lines, this.heightScale, building.language.category) * presence;
      this.heights[building.id] = height;
      if (height <= 0) {
        matrix.makeScale(0, 0, 0);
        matrix.setPosition(lot.cx, lot.baseY, lot.cz);
        // Rubble stays hoverable; empty lots do not.
        const rubble = this.ruinVisible(building.id) ? this.ruins.rubbleHeight(building.id) : 0;
        if (rubble > 0) {
          this.picker.setHeight(building.id, lot.baseY, lot.baseY + rubble);
        } else {
          this.picker.setHeight(building.id, -1e6, -1e6);
        }
      } else {
        matrix.makeScale(lot.w, height, lot.d);
        matrix.setPosition(lot.cx, lot.baseY, lot.cz);
        this.picker.setHeight(building.id, lot.baseY, lot.baseY + height);
      }
      this.buildingMesh.setMatrixAt(building.id, matrix);
    }
    this.buildingMesh.instanceMatrix.needsUpdate = true;
    // Roof dressing describes today's skyline; it waits while history replays.
    this.dressing.setRoofsVisible(state === null);
    if (state === null) {
      this.dressing.updateRoofs({
        heightOf: (id) => this.heights[id] ?? 0,
        styleOf: (id, w, d, h) =>
          towerStyle(w, d, h, this.seeds[id] ?? 0, this.glowLevels[id] ?? 0),
      });
    }
    this.ruins.setRuined((id) => this.ruinVisible(id));
    this.updateDistrictVisibility();
    this.placeOutline(this.hoverOutline, this.hovered, 0.15);
    this.placeOutline(this.selectOutline, this.selected, 0.3);
  }

  private repaint(): void {
    for (const building of this.model.buildings) {
      this.colorOf(building.id);
      this.buildingMesh.setColorAt(building.id, color);
    }
    const attribute = this.buildingMesh.instanceColor;
    if (attribute) attribute.needsUpdate = true;
  }

  /** The colour a building is drawn with right now, left in `color`. */
  private colorOf(id: number): void {
    color.fromArray(this.lens ?? this.baseColors, id * 3);
    if (this.spotlight && this.spotlight[id] !== 1) {
      color.lerp(FADED, FADE_AMOUNT);
    }
    if (id === this.hovered) {
      color.lerp(HIGHLIGHT, 0.35);
    }
  }

  private paint(id: number): void {
    if (id < 0 || id >= this.model.buildings.length) {
      return;
    }
    this.colorOf(id);
    this.buildingMesh.setColorAt(id, color);
    const attribute = this.buildingMesh.instanceColor;
    if (attribute) {
      attribute.addUpdateRange(id * 3, 3);
      attribute.needsUpdate = true;
    }
  }

  private placeOutline(outline: LineSegments, id: number, grow: number): void {
    const box = id >= 0 ? this.buildingBox(id) : null;
    if (!box) {
      outline.visible = false;
      return;
    }
    outline.visible = true;
    outline.position.set((box.minX + box.maxX) / 2, box.minY - grow / 2, (box.minZ + box.maxZ) / 2);
    outline.scale.set(
      box.maxX - box.minX + grow,
      box.maxY - box.minY + grow,
      box.maxZ - box.minZ + grow,
    );
  }
}
