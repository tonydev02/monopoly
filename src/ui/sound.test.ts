import { describe, expect, it, vi } from 'vitest';
import { MUTE_KEY, Sound } from './sound.ts';

/** A Storage that keeps its items in memory. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key: string) => items.get(key) ?? null,
    key: (index: number) => [...items.keys()][index] ?? null,
    removeItem: (key: string) => void items.delete(key),
    setItem: (key: string, value: string) => void items.set(key, String(value)),
  } as Storage;
}

/** An audio context that counts the sound parts it is asked to make. It makes no sound. */
function fakeContext() {
  const made = { oscillators: 0, sources: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => {
    const n = {
      connect(target: unknown) {
        return target ?? n;
      },
      start() {},
      stop() {},
      gain: param(),
      frequency: param(),
      Q: param(),
      type: 'sine',
    };
    return n;
  };
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    createGain: node,
    createBiquadFilter: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(800) }),
    createBufferSource: () => {
      made.sources += 1;
      return node();
    },
    createOscillator: () => {
      made.oscillators += 1;
      return node();
    },
    resume: vi.fn(() => Promise.resolve()),
  };
  return { context: context as unknown as AudioContext, made };
}

describe('sound', () => {
  it('makes no audio context until the first gesture, and makes it only once', () => {
    const factory = vi.fn(() => fakeContext().context);
    const sound = new Sound(memoryStorage(), factory);
    sound.play('hop');
    expect(factory).not.toHaveBeenCalled();
    sound.unlock();
    sound.unlock();
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('makes sound once unlocked, and none when muted', () => {
    const { context, made } = fakeContext();
    const sound = new Sound(memoryStorage(), () => context);
    sound.unlock();
    sound.play('hop');
    expect(made.oscillators).toBeGreaterThan(0);
    const before = made.oscillators;
    sound.setMuted(true);
    sound.play('hop', 3);
    sound.play('tet');
    expect(made.oscillators).toBe(before);
  });

  it('a hop walked several spaces is one sound per space', () => {
    const { context, made } = fakeContext();
    const sound = new Sound(memoryStorage(), () => context);
    sound.unlock();
    sound.play('hop', 1);
    const one = made.oscillators;
    sound.play('hop', 4);
    expect(made.oscillators - one).toBe(one * 4);
  });

  it('remembers the mute choice in this browser', () => {
    const storage = memoryStorage();
    const first = new Sound(storage, () => null);
    expect(first.isMuted).toBe(false);
    first.setMuted(true);
    expect(storage.getItem(MUTE_KEY)).toBe('1');
    expect(new Sound(storage, () => null).isMuted).toBe(true);
    first.setMuted(false);
    expect(new Sound(storage, () => null).isMuted).toBe(false);
  });

  it('a browser without audio, or storage that is blocked, does not stop the page', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    const sound = new Sound(blocked, () => null);
    expect(sound.isMuted).toBe(false);
    expect(() => sound.setMuted(true)).not.toThrow();
    expect(() => sound.unlock()).not.toThrow();
    expect(() => sound.play('dice')).not.toThrow();
  });
});
