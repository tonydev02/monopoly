import { describe, expect, it } from 'vitest';
import { easeOutBack, Motion } from './motion.ts';

function clockAt(time: { now: number }) {
  return () => time.now;
}

describe('Motion', () => {
  it('runs a job from 0 to 1 and resolves when it is done', async () => {
    const time = { now: 0 };
    let requested = 0;
    const motion = new Motion({ reducedMotion: false, request: () => (requested += 1), clock: clockAt(time) });
    const seen: number[] = [];
    const done = motion.play(100, (progress) => seen.push(progress));
    expect(requested).toBe(1);
    expect(motion.active).toBe(true);
    time.now = 50;
    expect(motion.tick()).toBe(true);
    time.now = 100;
    expect(motion.tick()).toBe(false);
    await done;
    expect(seen).toEqual([0.5, 1]);
    expect(motion.active).toBe(false);
  });

  it('ends at once under reduced motion, with the final state', async () => {
    const motion = new Motion({ reducedMotion: true, request: () => {} });
    const seen: number[] = [];
    await motion.play(500, (progress) => seen.push(progress));
    expect(seen).toEqual([1]);
    expect(motion.active).toBe(false);
  });

  it('divides every duration by the speed', () => {
    const time = { now: 0 };
    const motion = new Motion({ reducedMotion: false, request: () => {}, clock: clockAt(time) });
    motion.speed = 2;
    void motion.play(100, () => {});
    time.now = 50;
    expect(motion.tick()).toBe(false);
  });

  it('keeps several jobs apart until each one finishes', () => {
    const time = { now: 0 };
    const motion = new Motion({ reducedMotion: false, request: () => {}, clock: clockAt(time) });
    void motion.play(100, () => {});
    void motion.play(300, () => {});
    time.now = 150;
    expect(motion.tick()).toBe(true);
    time.now = 300;
    expect(motion.tick()).toBe(false);
  });
});

describe('easeOutBack', () => {
  it('starts at 0 and ends at 1, overshooting a little in between', () => {
    expect(easeOutBack(0)).toBeCloseTo(0, 10);
    expect(easeOutBack(1)).toBeCloseTo(1, 10);
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => easeOutBack(i / 100)));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.15);
  });
});
