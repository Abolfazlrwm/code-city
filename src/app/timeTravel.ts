import type { Timeline } from '../model/timeline.ts';
import { fileCountAt, snapshotIndexAt, writeStateAt } from '../model/timeline.ts';
import type { CityView } from '../render/cityView.ts';
import type { Stage } from '../render/stage.ts';
import type { Speed, TimeBar } from '../ui/timeBar.ts';

/** Seconds a full replay of history takes at 1× speed. */
export const REPLAY_SECONDS = 24;

/**
 * Plays a timeline back on a city view: advances time while playing, writes
 * interpolated heights every frame and keeps the time bar in sync.
 */
export class TimeTravel {
  private readonly stage: Stage;
  private readonly view: CityView;
  private readonly timeline: Timeline;
  private readonly bar: TimeBar;
  private readonly lines: Float32Array;
  private readonly presence: Float32Array;
  private readonly ruined: Uint8Array;
  private readonly stopFrames: () => void;
  private time: number;
  private playing = false;
  private speed: Speed = 1;
  /** A before/after transition in progress: where it stops and how fast it goes (ms per s). */
  private transition: { to: number; rate: number } | null = null;

  constructor(stage: Stage, view: CityView, timeline: Timeline, bar: TimeBar) {
    this.stage = stage;
    this.view = view;
    this.timeline = timeline;
    this.bar = bar;
    this.lines = new Float32Array(timeline.buildingCount);
    this.presence = new Float32Array(timeline.buildingCount);
    this.ruined = new Uint8Array(timeline.buildingCount);
    this.time = this.start;
    bar.setTicks(timeline.times.map((time) => this.fractionOf(time)));
    this.stopFrames = stage.onFrame((delta) => this.tick(delta));
    this.apply();
  }

  get start(): number {
    return this.timeline.times[0] ?? 0;
  }

  get end(): number {
    return this.timeline.times[this.timeline.times.length - 1] ?? 0;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentTime(): number {
    return this.time;
  }

  /** The sampled history being played. */
  get history(): Timeline {
    return this.timeline;
  }

  /**
   * Show moment `from`, then let the city change into moment `to` over
   * `seconds` (instantly when seconds is 0): a before/after transition.
   */
  transitionBetween(from: number, to: number, seconds: number): void {
    const start = this.timeline.times[from];
    const end = this.timeline.times[to];
    if (start === undefined || end === undefined) return;
    if (seconds <= 0 || start === end) {
      this.transition = null;
      this.playing = false;
      this.time = end;
      this.apply();
      return;
    }
    this.time = start;
    this.transition = { to: end, rate: (end - start) / seconds };
    this.playing = true;
    this.apply();
  }

  play(): void {
    this.transition = null;
    if (this.time >= this.end) {
      this.time = this.start;
    }
    this.playing = true;
    this.apply();
  }

  pause(): void {
    this.transition = null;
    this.playing = false;
    this.apply();
  }

  togglePlay(): void {
    if (this.playing) {
      this.pause();
    } else {
      this.play();
    }
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
  }

  /** Jump to a fraction (0–1) of the history. */
  seek(fraction: number): void {
    this.transition = null;
    this.time = this.start + (this.end - this.start) * Math.min(1, Math.max(0, fraction));
    this.apply();
  }

  /** Jump to the previous/next sampled moment. */
  step(direction: -1 | 1): void {
    const index = snapshotIndexAt(this.timeline, this.time);
    const atSnapshot = this.timeline.times[index] === this.time;
    const target = direction > 0 ? index + 1 : atSnapshot ? Math.max(0, index - 1) : index;
    const time = this.timeline.times[Math.min(this.timeline.times.length - 1, target)];
    if (time !== undefined) {
      this.playing = false;
      this.time = time;
      this.apply();
    }
  }

  dispose(): void {
    this.stopFrames();
  }

  private fractionOf(time: number): number {
    const span = this.end - this.start;
    return span <= 0 ? 1 : (time - this.start) / span;
  }

  private tick(delta: number): boolean {
    if (!this.playing) {
      return false;
    }
    const transition = this.transition;
    if (transition) {
      const next = this.time + transition.rate * delta;
      const arrived = transition.rate > 0 ? next >= transition.to : next <= transition.to;
      this.time = arrived ? transition.to : next;
      if (arrived) {
        this.playing = false;
        this.transition = null;
      }
      this.apply();
      return !arrived;
    }
    const span = Math.max(1, this.end - this.start);
    this.time = Math.min(this.end, this.time + (delta / REPLAY_SECONDS) * span * this.speed);
    if (this.time >= this.end) {
      this.playing = false;
    }
    this.apply();
    return true;
  }

  private apply(): void {
    writeStateAt(this.timeline, this.time, this.lines, this.presence, this.ruined);
    this.view.setTimeState(this.lines, this.presence, this.ruined);
    const index = snapshotIndexAt(this.timeline, this.time);
    this.bar.update({
      time: this.time,
      fraction: this.fractionOf(this.time),
      playing: this.playing,
      files: fileCountAt(this.timeline, this.time),
      commitMessage: this.timeline.commits[index]?.message ?? '',
    });
    this.stage.requestRender();
  }
}
