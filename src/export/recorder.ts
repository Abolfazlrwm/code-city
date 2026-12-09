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
}

/**
 * Record the canvas while the camera makes one full turn around its target.
 * Manual camera control is paused meanwhile; the recording stops early (and
 * still resolves with what was captured) when the signal aborts.
 */
export function recordOrbit(
  stage: Stage,
  format: VideoFormat,
  options: RecordOptions,
): Promise<Blob> {
  const { camera, controls } = stage;
  const canvas = stage.renderer.domElement;
  const stream = canvas.captureStream(options.fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: 8_000_000,
  });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  });

  const target = controls.target.clone();
  const offset = camera.position.clone().sub(target);
  const radius = Math.hypot(offset.x, offset.z);
  const startAngle = Math.atan2(offset.z, offset.x);
  const wasEnabled = controls.enabled;
  controls.enabled = false;
  stage.stopInertia();

  return new Promise<Blob>((resolve, reject) => {
    let elapsed = 0;
    let finished = false;
    const finish = (): void => {
      if (finished) {
        return;
      }
      finished = true;
      stopFrames();
      controls.enabled = wasEnabled;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      for (const track of stream.getTracks()) {
        track.stop();
      }
    };
    recorder.addEventListener('stop', () => {
      resolve(new Blob(chunks, { type: format.mimeType }));
    });
    recorder.addEventListener('error', () => {
      finish();
      reject(new Error('Recording failed'));
    });
    options.signal?.addEventListener('abort', finish);

    const stopFrames = stage.onFrame((delta) => {
      elapsed += delta;
      const fraction = Math.min(1, elapsed / options.seconds);
      const angle = startAngle + fraction * Math.PI * 2;
      camera.position.set(
        target.x + Math.cos(angle) * radius,
        target.y + offset.y,
        target.z + Math.sin(angle) * radius,
      );
      camera.lookAt(target);
      options.onProgress?.(fraction);
      if (fraction >= 1) {
        finish();
      }
      return true;
    });
    recorder.start(250);
  });
}
