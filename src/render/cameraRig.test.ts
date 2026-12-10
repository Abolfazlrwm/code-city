import { Fog, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from './cameraRig.ts';
import type { Stage } from './stage.ts';

/** Just enough of a stage for framing: a camera, a target and the map's size. */
function fakeStage(width: number, height: number): Stage {
  const camera = new PerspectiveCamera(50, width / height, 0.5, 6000);
  const scene = new Scene();
  scene.fog = new Fog(0x000000, 600, 2400);
  const target = new Vector3();
  const controls = {
    target,
    minDistance: 4,
    maxDistance: 4000,
    addEventListener: () => undefined,
    update: () => {
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return false;
    },
  };
  const stage = {
    camera,
    controls,
    scene,
    width,
    height,
    onFrame: () => () => undefined,
    stopInertia: () => undefined,
    requestRender: () => undefined,
  };
  return stage as unknown as Stage;
}

/** Where a point lands on screen (normalised device coordinates). */
function onScreen(stage: Stage, point: Vector3): Vector3 {
  stage.camera.updateMatrixWorld();
  return point.clone().project(stage.camera);
}

// A narrow city with one tower far taller than it is wide.
const center = new Vector3(0, 0, 0);
const roof = new Vector3(0, 120, 0);
const radius = Math.hypot(30, 30, 120);

describe('CameraRig.frame', () => {
  it('backs away until the tallest roof is in the picture', () => {
    const plain = fakeStage(1440, 900);
    new CameraRig(plain).frame(center, radius, false);
    expect(onScreen(plain, roof).y).toBeGreaterThan(0.9);

    const kept = fakeStage(1440, 900);
    new CameraRig(kept).frame(center, radius, false, [roof]);
    const point = onScreen(kept, roof);
    expect(point.y).toBeLessThanOrEqual(0.9);
    expect(Math.abs(point.x)).toBeLessThanOrEqual(0.94);
    expect(kept.camera.position.length()).toBeGreaterThan(plain.camera.position.length());
  });

  it('looks at the centre it frames', () => {
    const stage = fakeStage(1440, 900);
    new CameraRig(stage).frame(new Vector3(40, 0, -10), radius, false);
    expect(stage.controls.target.toArray()).toEqual([40, 0, -10]);
    expect(stage.controls.maxDistance).toBeGreaterThan(stage.camera.position.distanceTo(center));
  });

  it('frames portrait screens by their width', () => {
    const portrait = fakeStage(390, 844);
    new CameraRig(portrait).frame(center, radius, false, [roof]);
    const landscape = fakeStage(844, 390);
    new CameraRig(landscape).frame(center, radius, false, [roof]);
    expect(portrait.camera.position.length()).toBeGreaterThan(landscape.camera.position.length());
  });
});
