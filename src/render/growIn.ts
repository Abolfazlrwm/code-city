import type { CityView } from './cityView.ts';
import type { Stage } from './stage.ts';

/** Heights a city had before: line counts and presence (0–1) per building id. */
export interface EarlierState {
  readonly lines: Float32Array;
  readonly presence: Float32Array;
}

function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/**
 * Animate a city from an earlier state to today: new buildings rise from the
 * ground, changed ones grow or shrink to their new height. Ruins stay ruins.
 * Returns a function that stops the animation and shows today at once.
 */
export function growIn(
  stage: Stage,
  view: CityView,
  from: EarlierState,
  seconds = 1.6,
): () => void {
  const buildings = view.model.buildings;
  const count = buildings.length;
  const toLines = new Float32Array(count);
  const toPresence = new Float32Array(count);
  const ruined = new Uint8Array(count);
  for (const building of buildings) {
    toLines[building.id] = building.lines;
    toPresence[building.id] = building.atHead ? 1 : 0;
    ruined[building.id] = building.atHead ? 0 : 1;
  }
  const lines = new Float32Array(count);
  const presence = new Float32Array(count);
  let elapsed = 0;
  let done = false;
  const write = (t: number): void => {
    const e = ease(t);
    for (let i = 0; i < count; i++) {
      const a = from.lines[i] ?? toLines[i] ?? 0;
      const b = toLines[i] ?? 0;
      lines[i] = a + (b - a) * e;
      const p = from.presence[i] ?? toPresence[i] ?? 0;
      presence[i] = p + ((toPresence[i] ?? 0) - p) * e;
    }
    view.setTimeState(lines, presence, ruined);
  };
  const finish = (): void => {
    if (done) return;
    done = true;
    stopFrames();
    view.clearTimeState();
    stage.requestRender();
  };
  const stopFrames = stage.onFrame((delta) => {
    if (done) return false;
    elapsed += delta;
    const t = Math.min(1, elapsed / seconds);
    write(t);
    if (t >= 1) {
      finish();
      return false;
    }
    return true;
  });
  write(0);
  stage.requestRender();
  return finish;
}
