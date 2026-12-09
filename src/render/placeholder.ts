import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { createRandom } from '../util/random.ts';

const PALETTE = [0x3178c6, 0xf1e05a, 0x3572a5, 0x00add8, 0xf34b7d, 0xdea584];

/** A deterministic demo skyline shown before any repository is loaded. */
export function createPlaceholderSkyline(blocks = 14): InstancedMesh {
  const random = createRandom(2026);
  const count = blocks * blocks;
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const material = new MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 });
  const mesh = new InstancedMesh(geometry, material, count);

  const matrix = new Matrix4();
  const color = new Color();
  const spacing = 12;
  const offset = ((blocks - 1) * spacing) / 2;
  let index = 0;
  for (let ix = 0; ix < blocks; ix++) {
    for (let iz = 0; iz < blocks; iz++) {
      const width = 5 + random() * 4;
      const depth = 5 + random() * 4;
      const height = 4 + random() ** 3 * 90;
      matrix.makeScale(width, height, depth);
      matrix.setPosition(ix * spacing - offset, 0, iz * spacing - offset);
      mesh.setMatrixAt(index, matrix);
      color.setHex(PALETTE[Math.floor(random() * PALETTE.length)] ?? 0x888888);
      mesh.setColorAt(index, color);
      index++;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.computeBoundingSphere();
  return mesh;
}
