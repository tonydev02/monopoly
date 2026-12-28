// Frame-driven animation for the table. A job runs from 0 to 1 over its duration. The scene draws only while a job
// is running (design section 5.2: redrawn only while something moves). Under reduced motion every job finishes at once.

export type Clock = () => number;

export interface MotionOptions {
  /** True when the user asks for reduced motion: jobs end at once, with their final state. */
  readonly reducedMotion: boolean;
  /** Asks for a frame. The stage uses this to start drawing again after a job begins. */
  readonly request: () => void;
  readonly clock?: Clock;
}

interface Job {
  readonly start: number;
  readonly duration: number;
  readonly step: (progress: number) => void;
  readonly resolve: () => void;
}

export class Motion {
  /** Divides every duration and wait, so a demo can run faster than the animations were drawn. */
  speed = 1;
  private jobs: Job[] = [];
  private readonly options: MotionOptions;
  private readonly clock: Clock;

  constructor(options: MotionOptions) {
    this.options = options;
    this.clock = options.clock ?? (() => performance.now());
  }

  get reducedMotion(): boolean {
    return this.options.reducedMotion;
  }

  /** True while any job is still running, so a frame is still needed. */
  get active(): boolean {
    return this.jobs.length > 0;
  }

  /** Runs `step` from progress 0 to 1 over `ms` milliseconds. Resolves when the last step has run. */
  play(ms: number, step: (progress: number) => void): Promise<void> {
    if (this.options.reducedMotion || ms <= 0) {
      step(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.jobs.push({ start: this.clock(), duration: ms / this.speed, step, resolve });
      this.options.request();
    });
  }

  /** Pauses for `ms` (divided by speed). Not tied to frames, so it works while nothing is drawn. */
  wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms / this.speed));
  }

  /** Moves every running job to `now` and finishes the ones that are done. Returns whether any job still runs. */
  tick(now: number = this.clock()): boolean {
    const running: Job[] = [];
    for (const job of this.jobs) {
      const progress = Math.min(1, Math.max(0, (now - job.start) / job.duration));
      job.step(progress);
      if (progress >= 1) job.resolve();
      else running.push(job);
    }
    this.jobs = running;
    return running.length > 0;
  }
}

/** Starts slow, ends slow. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** Overshoots its target a little, then settles: a pop-up with a small bounce. Starts at 0 and ends at 1. */
export function easeOutBack(t: number, overshoot = 1.5): number {
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
}
