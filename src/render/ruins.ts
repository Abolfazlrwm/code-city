import {
  BoxGeometry,
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { CityModel } from '../model/cityModel.ts';
import { createRandom, hashString } from '../util/random.ts';

/** Rubble pieces per ruin (the last one is a standing wall fragment). */
const PIECES = 5;
/** Ruins beyond this count are not drawn (the largest are kept). */
export const MAX_RUINS = 8000;

const ZERO = new Matrix4().makeScale(0, 0, 0);
const DUST = new Color(0.47, 0.44, 0.4);

/**
 * Rubble for buildings whose file was deleted: a few tilted concrete blocks
 * and one broken wall per lot, generated deterministically from the path so a
 * ruin always looks the same. Visibility is toggled per ruin (present-day view
 * or a moment in time travel) without rebuilding anything.
 */
export class RuinsLayer {
  readonly mesh: InstancedMesh<BoxGeometry, MeshStandardMaterial>;
  /** Building ids that can become ruins, in instance order. */
  private readonly candidates: number[];
  private readonly baseMatrices: Float32Array;
  private readonly heights = new Map<number, number>();
  private visibleKey = '';

  constructor(model: CityModel, layout: CityLayout) {
    const lotOf = (id: number) => layout.lots[layout.lotByFile[id] ?? -1];
    this.candidates = model.buildings
      .filter((building) => !building.atHead && lotOf(building.id) !== undefined)
      .sort((a, b) => b.footprint - a.footprint)
      .slice(0, MAX_RUINS)
      .map((building) => building.id);

    const count = Math.max(1, this.candidates.length * PIECES);
    this.mesh = new InstancedMesh(
      new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new MeshStandardMaterial({ roughness: 1, metalness: 0 }),
      count,
    );
    this.mesh.count = this.candidates.length * PIECES;
    this.mesh.name = 'ruins';
    this.mesh.frustumCulled = false;
    this.baseMatrices = new Float32Array(count * 16);

    const matrix = new Matrix4();
    const position = new Vector3();
    const rotation = new Quaternion();
    const euler = new Euler();
    const scale = new Vector3();
    const color = new Color();
    this.candidates.forEach((id, ruin) => {
      const building = model.buildings[id];
      const lot = lotOf(id);
      if (!building || !lot) {
        return;
      }
      const random = createRandom(hashString(building.path));
      const side = Math.min(lot.w, lot.d);
      let tallest = 0;
      for (let piece = 0; piece < PIECES; piece++) {
        const wall = piece === PIECES - 1;
        const w = wall ? side * (0.5 + random() * 0.4) : lot.w * (0.18 + random() * 0.28);
        const d = wall ? side * 0.12 : lot.d * (0.18 + random() * 0.28);
        const h = wall
          ? Math.min(side * 0.9, 1 + random() * 2.5)
          : Math.min(side * 0.35, 0.25 + random() * 0.9);
        tallest = Math.max(tallest, h);
        position.set(
          lot.cx + (random() - 0.5) * (lot.w - w) * 0.9,
          lot.baseY - 0.05,
          lot.cz + (random() - 0.5) * (lot.d - d) * 0.9,
        );
        euler.set(
          (random() - 0.5) * 0.5,
          random() * Math.PI,
          (random() - 0.5) * (wall ? 0.2 : 0.6),
        );
        rotation.setFromEuler(euler);
        scale.set(w, h, d);
        matrix.compose(position, rotation, scale);
        matrix.toArray(this.baseMatrices, (ruin * PIECES + piece) * 16);
        color
          .set(building.language.color)
          .lerp(DUST, 0.75)
          .multiplyScalar(0.8 + random() * 0.35);
        this.mesh.setColorAt(ruin * PIECES + piece, color);
        this.mesh.setMatrixAt(ruin * PIECES + piece, ZERO);
      }
      this.heights.set(id, tallest);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Building ids that may be shown as ruins. */
  get ruinIds(): readonly number[] {
    return this.candidates;
  }

  /** Height of a ruin's rubble (for picking), 0 if the building has no ruin. */
  rubbleHeight(id: number): number {
    return this.heights.get(id) ?? 0;
  }

  /** Show exactly the ruins whose building id is in `ruined`. */
  setRuined(isRuined: (id: number) => boolean): void {
    let key = '';
    for (const id of this.candidates) {
      key += isRuined(id) ? '1' : '0';
    }
    if (key === this.visibleKey) {
      return;
    }
    this.visibleKey = key;
    const matrix = new Matrix4();
    this.candidates.forEach((_id, ruin) => {
      const visible = key[ruin] === '1';
      for (let piece = 0; piece < PIECES; piece++) {
        const instance = ruin * PIECES + piece;
        if (visible) {
          matrix.fromArray(this.baseMatrices, instance * 16);
          this.mesh.setMatrixAt(instance, matrix);
        } else {
          this.mesh.setMatrixAt(instance, ZERO);
        }
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
