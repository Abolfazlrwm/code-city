import type { Stage } from '../render/stage.ts';

export interface VideoFormat {
  readonly mimeType: string;
  readonly extension: 'webm' | 'mp4';
}

/** Preferred first: WebM (VP9, VP8), then MP4 for browsers that only record that (Safari). */
const CANDIDATES: readonly VideoFormat[] = [
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
  { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
  { mimeType: 'video/mp4', extension: 'mp4' },
];

/** The best format this browser's MediaRecorder supports, or null when it cannot record. */
export function pickVideoFormat(isSupported: (type: string) => boolean): VideoFormat | null {
  return CANDIDATES.find((candidate) => isSupported(candidate.mimeType)) ?? null;
}

/** Whether recording can work at all here. */
export function browserVideoFormat(): VideoFormat | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    return null;
  }
  if (!('captureStream' in HTMLCanvasElement.prototype)) {
    return null;
  }
  return pickVideoFormat((type) => MediaRecorder.isTypeSupported(type));
}

export interface RecordOptions {
  /** Length of one full turn around the city. */
  readonly seconds: number;
  readonly fps: number;
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
  /** Drawn over every frame, e.g. a caption naming the repository and the data date. */
  readonly overlay?: (canvas: HTMLCanvasElement) => void;
}

/**
 * The stream to record: the 3D canvas itself, or a 2D copy of each frame with
 * the overlay drawn on top (copied right after rendering, while the frame is valid).
 */
function recordingStream(
  stage: Stage,
  fps: number,
  overlay: ((canvas: HTMLCanvasElement) => void) | undefined,
): { stream: MediaStream; stop: () => void } {
  const source = stage.renderer.domElement;
  const context = overlay ? document.createElement('canvas').getContext('2d') : null;
  if (!overlay || !context) return { stream: source.captureStream(fps), stop: () => undefined };
  const canvas = context.canvas;
  // A fixed size: dynamic resolution may resize the 3D canvas mid-recording.
  canvas.width = source.width;
  canvas.height = source.height;
  const copy = (): void => {
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    overlay(canvas);
  };
  copy();
  return { stream: canvas.captureStream(fps), stop: stage.onRendered(copy) };
}

/**
 * Record the canvas while the camera makes one full turn around its target.
 * Manual camera control is paused meanwhile; the recording stops early (and
 * still resolves with what was captured) when the signal aborts.
 */
export async function recordOrbit(
  stage: Stage,
  format: VideoFormat,
  options: RecordOptions,
): Promise<Blob> {
  options.signal?.throwIfAborted();
  const { camera, controls } = stage;
  const target = controls.target.clone();
  const position = camera.position.clone();
  const offset = position.clone().sub(target);
  const radius = Math.hypot(offset.x, offset.z);
  const angleAtStart = Math.atan2(offset.z, offset.x);
  const wasEnabled = controls.enabled;
  const { stream, stop: stopCopying } = recordingStream(stage, options.fps, options.overlay);
  let stopFrames: (() => void) | undefined;
  let stopRecording: (() => void) | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  try {
    const recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 8_000_000,
    });
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    const completion = new Promise<Blob>((resolve, reject) => {
      recorder.addEventListener('stop', () => {
        const clip = new Blob(chunks, { type: format.mimeType });
        if (clip.size > 0) resolve(clip);
        else reject(new Error('No video frames were recorded'));
      });
      recorder.addEventListener('error', () => {
        reject(new Error('Recording failed'));
      });
    });
    stopRecording = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    controls.enabled = false;
    stage.stopInertia();
    recorder.start(250);
    const start = performance.now();
    const duration = options.seconds * 1000;
    // Real time, not the simulation's capped delta: a slow GPU still makes a ten-second clip.
    stopFrames = stage.onFrame(() => {
      const fraction = Math.min(1, (performance.now() - start) / duration);
      const angle = angleAtStart + fraction * Math.PI * 2;
      camera.position.set(
        target.x + Math.cos(angle) * radius,
        position.y,
        target.z + Math.sin(angle) * radius,
      );
      camera.lookAt(target);
      options.onProgress?.(fraction);
      return true;
    });
    options.signal?.addEventListener('abort', stopRecording, { once: true });
    deadline = setTimeout(stopRecording, duration);
    stage.requestRender();
    return await completion;
  } finally {
    if (deadline !== undefined) clearTimeout(deadline);
    if (stopRecording) options.signal?.removeEventListener('abort', stopRecording);
    stopFrames?.();
    stopCopying();
    for (const track of stream.getTracks()) track.stop();
    controls.enabled = wasEnabled;
    controls.target.copy(target);
    camera.position.copy(position);
    controls.update();
    stage.requestRender();
  }
}
