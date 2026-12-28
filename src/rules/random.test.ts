import { describe, expect, it } from 'vitest';
import { randomInt, seedRandom, shuffle } from './random.ts';

function draws(seed: number, count: number, min: number, max: number): number[] {
  let random = seedRandom(seed);
  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    const draw = randomInt(random, min, max);
    values.push(draw.value);
    random = draw.random;
  }
  return values;
}

describe('the seeded random source', () => {
  it('replays the same numbers from the same seed', () => {
    expect(draws(42, 50, 1, 6)).toEqual(draws(42, 50, 1, 6));
  });

  it('gives different numbers from a different seed', () => {
    expect(draws(42, 50, 1, 6)).not.toEqual(draws(43, 50, 1, 6));
  });

  it('keeps every whole-number draw inside the requested range', () => {
    const values = draws(7, 2000, 1, 6);
    expect(values.every((v) => Number.isInteger(v) && v >= 1 && v <= 6)).toBe(true);
    expect(Math.min(...values)).toBe(1);
    expect(Math.max(...values)).toBe(6);
  });

  it('returns a new state and leaves the state it was given unchanged', () => {
    const before = seedRandom(5);
    const draw = randomInt(before, 1, 6);
    expect(before).toEqual(seedRandom(5));
    expect(draw.random).not.toBe(before);
  });

  it('shuffles to a permutation, the same way from the same seed', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    const first = shuffle(seedRandom(9), items).value;
    const second = shuffle(seedRandom(9), items).value;
    expect(first).toEqual(second);
    expect([...first].sort()).toEqual(items);
    expect(items).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('refuses a seed that is not a safe integer', () => {
    expect(() => seedRandom(1.5)).toThrow(RangeError);
  });
});
