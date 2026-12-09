import type { MotionMode } from './look.ts';

type Listener = (reduced: boolean) => void;

const media =
  typeof window === 'undefined' ? null : window.matchMedia('(prefers-reduced-motion: reduce)');
const listeners = new Set<Listener>();
let mode: MotionMode = 'system';

/** Whether animation should be avoided: the visitor's setting, else the system's. */
export function reducedMotion(): boolean {
  return mode === 'reduced' || (mode === 'system' && media?.matches === true);
}

/** Let the stylesheet follow the same decision as the 3D scene. */
function mirror(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.motion = reducedMotion() ? 'reduced' : 'full';
}

function notify(): void {
  const reduced = reducedMotion();
  mirror();
  for (const listener of listeners) listener(reduced);
}

mirror();

media?.addEventListener('change', () => {
  if (mode === 'system') notify();
});

export function setMotionMode(next: MotionMode): void {
  const before = reducedMotion();
  mode = next;
  if (reducedMotion() !== before) notify();
}

/** Subscribe to changes; returns an unsubscribe function. */
export function onMotionChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
