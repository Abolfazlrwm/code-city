import { describe, expect, it } from 'vitest';
import { pickVideoFormat } from './recorder.ts';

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
