import { describe, expect, it } from 'vitest';
import { PACE_KEY, Pace, isPaceKind } from './pace.ts';

function memory(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as unknown as Storage;
}

describe('the bot speed', () => {
  it('is normal when nothing is remembered, with a pause of 900 ms a step', () => {
    const pace = new Pace(memory());
    expect(pace.current).toBe('normal');
    expect(pace.ms).toBe(900);
  });

  it('reads the choice remembered in this browser, and ignores a value it does not know', () => {
    expect(new Pace(memory({ [PACE_KEY]: 'fast' })).current).toBe('fast');
    expect(new Pace(memory({ [PACE_KEY]: 'warp' })).current).toBe('normal');
  });

  it('skip waits for nothing', () => {
    expect(new Pace(memory({ [PACE_KEY]: 'skip' })).ms).toBe(0);
  });

  it('takes the page address over the remembered choice, without remembering it', () => {
    const storage = memory({ [PACE_KEY]: 'normal' });
    const pace = new Pace(storage, 'skip');
    expect(pace.current).toBe('skip');
    expect(storage.getItem(PACE_KEY)).toBe('normal');
  });

  it('remembers a change and tells the listeners once', () => {
    const storage = memory();
    const pace = new Pace(storage);
    let calls = 0;
    pace.onChange(() => (calls += 1));
    pace.set('fast');
    pace.set('fast');
    expect(pace.current).toBe('fast');
    expect(storage.getItem(PACE_KEY)).toBe('fast');
    expect(calls).toBe(1);
  });

  it('recognises the three choices only', () => {
    expect(isPaceKind('normal') && isPaceKind('fast') && isPaceKind('skip')).toBe(true);
    expect(isPaceKind('slow')).toBe(false);
    expect(isPaceKind(null)).toBe(false);
  });
});
