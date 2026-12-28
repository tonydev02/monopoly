// The one source of randomness in the rules. It is a value, not a hidden generator:
// every draw returns the next state, so the same seed and the same actions replay the same game.
// Algorithm: mulberry32, a 32-bit generator. Integer-only arithmetic gives the same numbers on any engine.

export interface RandomState {
  /** Unsigned 32-bit state. */
  readonly state: number;
}

export interface Draw<T> {
  readonly value: T;
  readonly random: RandomState;
}

const INCREMENT = 0x6d2b79f5;

export function seedRandom(seed: number): RandomState {
  if (!Number.isSafeInteger(seed)) throw new RangeError('seed must be a safe integer');
  return { state: seed >>> 0 };
}

/** A float in [0, 1) from the next step of the generator. */
function nextFloat(random: RandomState): Draw<number> {
  const a = (random.state + INCREMENT) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = (t ^ (t >>> 14)) >>> 0;
  return { value: value / 4294967296, random: { state: a } };
}

/** A whole number from min to max, both included. */
export function randomInt(random: RandomState, min: number, max: number): Draw<number> {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`bad integer range ${min}..${max}`);
  }
  const draw = nextFloat(random);
  return { value: min + Math.floor(draw.value * (max - min + 1)), random: draw.random };
}

/** Fisher-Yates shuffle. Returns a new array; the input is not changed. */
export function shuffle<T>(random: RandomState, items: readonly T[]): Draw<T[]> {
  const result = [...items];
  let current = random;
  for (let i = result.length - 1; i > 0; i--) {
    const draw = randomInt(current, 0, i);
    current = draw.random;
    const j = draw.value;
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return { value: result, random: current };
}
