import { Fog, MathUtils, Spherical, Vector3 } from 'three';
import type { CameraView } from '../app/router.ts';
import type { Box3Like } from './cityView.ts';
import { reducedMotion } from './motion.ts';
import type { Stage } from './stage.ts';

export interface CameraBookmark {
  readonly position: Vector3;
  readonly target: Vector3;
}

interface Flight {
  readonly fromPosition: Vector3;
  readonly toPosition: Vector3;
  readonly fromTarget: Vector3;
  readonly toTarget: Vector3;
  readonly duration: number;
  readonly clearance: number;
  elapsed: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Smooth camera moves: frame the whole city or fly to a building. */
export class CameraRig {
  private readonly stage: Stage;
  private flight: Flight | null = null;
  private speed = 1;

  constructor(stage: Stage) {
    this.stage = stage;
    stage.onFrame((delta) => this.step(delta));
    // Any manual interaction cancels an automatic flight.
    stage.controls.addEventListener('start', () => {
      this.flight = null;
    });
  }

  /** Visitor's camera speed (0.5–2): scales flights and keyboard steps. */
  setSpeed(speed: number): void {
    this.speed = Math.min(2, Math.max(0.5, speed));
  }

  bookmark(): CameraBookmark {
    return {
      position: this.stage.camera.position.clone(),
      target: this.stage.controls.target.clone(),
    };
  }

  returnTo(bookmark: CameraBookmark): void {
    this.flyTo(bookmark.position, bookmark.target, 0.85);
  }

  /** Move the camera to a position looking at a target (a photo preset, a shared view). */
  goToView(view: CameraView, animate = true): void {
    this.goTo(new Vector3(...view.position), new Vector3(...view.target), animate);
  }

  goTo(position: Vector3, target: Vector3, animate = true): void {
    this.flyTo(position, target, animate ? 1.2 : 0);
  }

  get isFlying(): boolean {
    return this.flight !== null;
  }

  /**
   * Frame a bounding sphere from a 3/4 view and adapt clipping, fog and zoom
   * limits. The sphere overestimates a flat city, so the camera comes 15 %
   * closer than the sphere needs; `keep` (the tallest roofs) moves it back
   * just enough that those points stay in the picture. Only the part of the
   * map that panels leave free counts (the stage centres the view there).
   */
  frame(center: Vector3, radius: number, animate = true, keep: readonly Vector3[] = []): void {
    const { camera, controls, scene } = this.stage;
    const fov = (camera.fov * Math.PI) / 180;
    const freeX = this.stage.visibleWidth / this.stage.width;
    const freeY = this.stage.visibleHeight / this.stage.height;
    // Portrait screens run out of horizontal field of view before vertical.
    const halfFov = Math.min(
      Math.atan(Math.tan(fov / 2) * freeY),
      Math.atan(Math.tan(fov / 2) * camera.aspect * freeX),
    );
    let distance = (radius / Math.sin(halfFov)) * 0.85;
    const direction = new Vector3(1, 0.9, 1.25).normalize();
    const near = Math.max(0.1, radius / 3000);
    const far = Math.max(2000, radius * 30);
    if (keep.length > 0) {
      // Centred, as the free part of the map shows it.
      const probe = camera.clone();
      probe.clearViewOffset();
      probe.near = near;
      probe.far = far;
      probe.updateProjectionMatrix();
      const point = new Vector3();
      for (let step = 0; step < 12; step++) {
        probe.position.copy(center).addScaledVector(direction, distance);
        probe.lookAt(center);
        probe.updateMatrixWorld();
        const inside = keep.every((target) => {
          point.copy(target).project(probe);
          return point.z < 1 && Math.abs(point.x) <= 0.94 * freeX && point.y <= 0.9 * freeY;
        });
        if (inside) break;
        distance *= 1.07;
      }
    }
    const position = center.clone().addScaledVector(direction, distance);

    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
    controls.minDistance = Math.max(2, radius / 150);
    controls.maxDistance = distance * 4;
    if (scene.fog instanceof Fog) {
      scene.fog.near = distance * 1.4;
      scene.fog.far = distance * 5;
    }
    this.flyTo(position, center, animate ? 1.1 : 0);
  }

  /** Fly towards a box, keeping the current viewing direction. */
  focus(box: Box3Like): void {
    const { camera, controls } = this.stage;
    const center = new Vector3(
      (box.minX + box.maxX) / 2,
      box.minY + (box.maxY - box.minY) * 0.6,
      (box.minZ + box.maxZ) / 2,
    );
    const size = Math.max(box.maxX - box.minX, box.maxY - box.minY, box.maxZ - box.minZ);
    // Far enough to keep the surrounding block in view.
    const distance = Math.max(size * 3, 32);
    const direction = camera.position.clone().sub(controls.target).normalize();
    direction.y = Math.max(direction.y, 0.35);
    direction.normalize();
    this.flyTo(center.clone().addScaledVector(direction, distance), center, 0.9);
  }

  /**
   * Keyboard camera control: turn around the target by `azimuth` radians,
   * tilt by `polar` radians and scale the distance by `zoom`, within the
   * orbit controls' limits.
   */
  nudge(azimuth: number, polar: number, zoom = 1): void {
    const { camera, controls } = this.stage;
    this.flight = null;
    this.stage.stopInertia();
    const offset = camera.position.clone().sub(controls.target);
    const spherical = new Spherical().setFromVector3(offset);
    spherical.theta += azimuth * this.speed;
    spherical.phi = MathUtils.clamp(
      spherical.phi + polar * this.speed,
      Math.max(0.05, controls.minPolarAngle),
      Math.min(Math.PI - 0.05, controls.maxPolarAngle),
    );
    spherical.radius = MathUtils.clamp(
      spherical.radius * zoom ** this.speed,
      controls.minDistance,
      controls.maxDistance,
    );
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    controls.update();
    this.stage.requestRender();
  }

  /** Approach a surveyed lookout on a lifted path rather than cutting
   * straight across the neighboring rooftops. Reduced motion still jumps. */
  visit(position: Vector3, target: Vector3, citySize: number): void {
    const length = this.stage.camera.position.distanceTo(position);
    this.flyTo(position, target, 1.25, Math.min(citySize * 0.3, length * 0.28));
  }

  private flyTo(position: Vector3, target: Vector3, duration: number, clearance = 0): void {
    const { camera, controls } = this.stage;
    // Leftover orbit inertia would fight the scripted move.
    this.stage.stopInertia();
    if (duration <= 0 || reducedMotion()) {
      camera.position.copy(position);
      controls.target.copy(target);
      controls.update();
      this.flight = null;
      this.stage.requestRender();
      return;
    }
    this.flight = {
      fromPosition: camera.position.clone(),
      toPosition: position,
      fromTarget: controls.target.clone(),
      toTarget: target,
      duration: duration / this.speed,
      clearance,
      elapsed: 0,
    };
    this.stage.requestRender();
  }

  private step(delta: number): boolean {
    const flight = this.flight;
    if (!flight) {
      return false;
    }
    flight.elapsed = Math.min(flight.duration, flight.elapsed + delta);
    const t = easeInOutCubic(flight.elapsed / flight.duration);
    const { camera, controls } = this.stage;
    camera.position.lerpVectors(flight.fromPosition, flight.toPosition, t);
    camera.position.y += 4 * t * (1 - t) * flight.clearance;
    controls.target.lerpVectors(flight.fromTarget, flight.toTarget, t);
    if (flight.elapsed >= flight.duration) {
      this.flight = null;
    }
    return true;
  }
}
