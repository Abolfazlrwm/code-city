import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Stage } from '../render/stage.ts';
import { pickVideoFormat, recordOrbit } from './recorder.ts';

describe('pickVideoFormat', () => {
  it('prefers VP9 WebM when available', () => {
    expect(pickVideoFormat(() => true)).toEqual({
      mimeType: 'video/webm;codecs=vp9',
      extension: 'webm',
    });
  });

  it('falls back to VP8 or plain WebM', () => {
    expect(pickVideoFormat((type) => type === 'video/webm;codecs=vp8')?.mimeType).toBe(
      'video/webm;codecs=vp8',
    );
    expect(pickVideoFormat((type) => type === 'video/webm')?.extension).toBe('webm');
  });

  it('uses MP4 where only MP4 can be recorded (Safari)', () => {
    expect(pickVideoFormat((type) => type.startsWith('video/mp4'))).toEqual({
      mimeType: 'video/mp4;codecs=avc1',
      extension: 'mp4',
    });
  });

  it('returns null when nothing is supported', () => {
    expect(pickVideoFormat(() => false)).toBeNull();
  });
});

describe('recordOrbit', () => {
  it('restores controls and stops capture tracks if the recorder cannot start', async () => {
    const stop = vi.fn();
    const controls = { enabled: true, target: new Vector3(), update: vi.fn() };
    const position = new Vector3(3, 4, 5);
    const stage = {
      controls,
      camera: { position },
      renderer: { domElement: { captureStream: () => ({ getTracks: () => [{ stop }] }) } },
      stopInertia: vi.fn(),
      requestRender: vi.fn(),
      onFrame: vi.fn(),
    };
    class Refused extends EventTarget {
      start(): void {
        throw new Error('encoder unavailable');
      }
    }
    vi.stubGlobal('MediaRecorder', Refused);
    try {
      await expect(
        recordOrbit(
          stage as unknown as Stage,
          { mimeType: 'video/webm', extension: 'webm' },
          { seconds: 10, fps: 30 },
        ),
      ).rejects.toThrow('encoder unavailable');
      expect(stop).toHaveBeenCalledOnce();
      expect(controls.enabled).toBe(true);
      expect(position.toArray()).toEqual([3, 4, 5]);
      expect(stage.onFrame).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
