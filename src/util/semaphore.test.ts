import { describe, expect, it } from 'vitest';
import { mapWithConcurrency, Semaphore } from './semaphore.ts';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

describe('Semaphore', () => {
  it('never runs more than `max` tasks at once', async () => {
    const semaphore = new Semaphore(2);
    let concurrent = 0;
    let peak = 0;
    const task = async () => {
      concurrent++;
      peak = Math.max(peak, concurrent);
      await tick();
      concurrent--;
    };
    await Promise.all(Array.from({ length: 7 }, () => semaphore.run(task)));
    expect(peak).toBe(2);
    expect(semaphore.running).toBe(0);
    expect(semaphore.waiting).toBe(0);
  });

  it('releases the slot when a task throws', async () => {
    const semaphore = new Semaphore(1);
    await expect(semaphore.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(semaphore.run(() => Promise.resolve(5))).resolves.toBe(5);
  });

  it('rejects invalid sizes', () => {
    expect(() => new Semaphore(0)).toThrow(RangeError);
  });
});

describe('mapWithConcurrency', () => {
  it('preserves input order', async () => {
    const result = await mapWithConcurrency([30, 10, 20], 2, async (value, index) => {
      await new Promise((resolve) => setTimeout(resolve, value / 10));
      return `${index}:${value}`;
    });
    expect(result).toEqual(['0:30', '1:10', '2:20']);
  });
});
