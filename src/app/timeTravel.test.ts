import { describe, expect, it } from 'vitest';
import type { CommitSummary } from '../github/types.ts';
import type { Timeline } from '../model/timeline.ts';
import type { CityView } from '../render/cityView.ts';
import type { FrameCallback, Stage } from '../render/stage.ts';
import type { TimeBar, TimeBarState } from '../ui/timeBar.ts';
import { REPLAY_SECONDS, TimeTravel } from './timeTravel.ts';

const commit = (message: string): CommitSummary => ({
  sha: message,
  treeSha: '',
  message,
  date: '',
  author: '',
});

// One building that grows from 10 to 30 lines over three snapshots at t = 0, 100, 200.
const timeline: Timeline = {
  times: [0, 100, 200],
  commits: [commit('first'), commit('middle'), commit('last')],
  fileCounts: [1, 1, 2],
  snapshotCount: 3,
  buildingCount: 1,
  lines: new Float32Array([10, 20, 30]),
  firstSeen: new Int32Array([0]),
};

function harness() {
  let frame: FrameCallback | null = null;
  const stage = {
    onFrame: (callback: FrameCallback) => {
      frame = callback;
      return () => {
        frame = null;
      };
    },
    requestRender: () => undefined,
  } as unknown as Stage;
  const drawn: number[] = [];
  const view = {
    setTimeState: (lines: Float32Array) => {
      drawn.push(lines[0] ?? -1);
    },
  } as unknown as CityView;
  const states: TimeBarState[] = [];
  let ticks: readonly number[] = [];
  const bar = {
    setTicks: (fractions: readonly number[]) => {
      ticks = fractions;
    },
    update: (state: TimeBarState) => {
      states.push(state);
    },
  } as unknown as TimeBar;
  const travel = new TimeTravel(stage, view, timeline, bar);
  return {
    travel,
    drawn,
    states,
    ticks: () => ticks,
    tick: (seconds: number) => frame?.(seconds, 0),
    hasFrame: () => frame !== null,
  };
}

describe('TimeTravel', () => {
  it('starts at the first snapshot with tick marks at every snapshot', () => {
    const { travel, drawn, ticks, states } = harness();
    expect(travel.currentTime).toBe(0);
    expect(drawn.at(-1)).toBe(10);
    expect(ticks()).toEqual([0, 0.5, 1]);
    expect(states.at(-1)).toMatchObject({ fraction: 0, playing: false, commitMessage: 'first' });
  });

  it('replays the whole history in REPLAY_SECONDS at 1× and stops at the end', () => {
    const { travel, tick, states } = harness();
    travel.play();
    expect(tick(REPLAY_SECONDS / 2)).toBe(true);
    expect(travel.currentTime).toBeCloseTo(100);
    tick(REPLAY_SECONDS);
    expect(travel.currentTime).toBe(200);
    expect(travel.isPlaying).toBe(false);
    expect(states.at(-1)).toMatchObject({ fraction: 1, files: 2, commitMessage: 'last' });
    // Idle frames do not ask for renders.
    expect(tick(0.1)).toBe(false);
  });

  it('plays a before/after transition between two moments, either way', () => {
    const { travel, tick, drawn } = harness();
    travel.transitionBetween(2, 0, 2);
    expect(travel.currentTime).toBe(200);
    expect(tick(1)).toBe(true);
    expect(travel.currentTime).toBeCloseTo(100);
    expect(tick(5)).toBe(false);
    expect(travel.currentTime).toBe(0);
    expect(travel.isPlaying).toBe(false);
    expect(drawn.at(-1)).toBe(10);
    // Without motion the city simply shows the second moment.
    travel.transitionBetween(0, 1, 0);
    expect(travel.currentTime).toBe(100);
    expect(travel.history.snapshotCount).toBe(3);
  });

  it('honours playback speed', () => {
    const { travel, tick } = harness();
    travel.setSpeed(4);
    travel.play();
    tick(REPLAY_SECONDS / 8);
    expect(travel.currentTime).toBeCloseTo(100);
  });

  it('restarts from the beginning when play is pressed at the end', () => {
    const { travel } = harness();
    travel.seek(1);
    travel.togglePlay();
    expect(travel.isPlaying).toBe(true);
    expect(travel.currentTime).toBe(0);
  });

  it('seeks by fraction (clamped) and steps between snapshots', () => {
    const { travel, drawn } = harness();
    travel.seek(0.25);
    expect(travel.currentTime).toBe(50);
    expect(drawn.at(-1)).toBeCloseTo(15);
    travel.seek(7);
    expect(travel.currentTime).toBe(200);
    travel.step(-1);
    expect(travel.currentTime).toBe(100);
    travel.step(-1);
    expect(travel.currentTime).toBe(0);
    travel.seek(0.75);
    travel.step(-1);
    expect(travel.currentTime).toBe(100);
    travel.step(1);
    expect(travel.currentTime).toBe(200);
  });

  it('stops listening to frames when disposed', () => {
    const { travel, hasFrame } = harness();
    expect(hasFrame()).toBe(true);
    travel.dispose();
    expect(hasFrame()).toBe(false);
  });
});
