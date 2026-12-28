// Sound made in code with the Web Audio API: no file is downloaded. The audio context is created only inside a user
// gesture (the first press or key on the page), because browsers keep audio silent until then. The mute choice is
// remembered in this browser.
import type { Cue } from './cues.ts';

export const MUTE_KEY = 'pho-phuong.muted';
/** Seconds between two hops when a token walks several spaces; the board's hop animation is 200 ms. */
const HOP_SPACING_S = 0.2;
const MASTER_GAIN = 0.5;

/** The audio context, or null where the browser has none. Injected so the code runs without audio in tests. */
export type ContextFactory = () => AudioContext | null;

interface Tone {
  readonly type: OscillatorType;
  readonly from: number;
  readonly to?: number;
  readonly start: number;
  readonly duration: number;
  readonly gain: number;
}

export class Sound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted: boolean;
  private readonly storage: Storage | null;
  private readonly createContext: ContextFactory;
  private readonly listeners = new Set<() => void>();

  constructor(storage: Storage | null, createContext: ContextFactory = browserContext) {
    this.storage = storage;
    this.createContext = createContext;
    this.muted = readMuted(storage);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Mutes or unmutes, and remembers the choice in this browser. */
  setMuted(value: boolean): void {
    this.muted = value;
    try {
      this.storage?.setItem(MUTE_KEY, value ? '1' : '0');
    } catch {
      // not remembered; the choice still applies to this page
    }
    if (this.master) this.master.gain.value = value ? 0 : MASTER_GAIN;
    for (const listener of this.listeners) listener();
  }

  /** Calls `listener` after each change of the mute choice. */
  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  /**
   * Called from a user gesture. The first call creates the audio context; later calls resume it if the browser paused it.
   * Until a gesture has happened, `play` does nothing.
   */
  unlock(): void {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    const context = this.createContext();
    if (!context) return;
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
    this.master.connect(context.destination);
  }

  /** Plays a cue `count` times, one after another. Silent when muted, or before the first gesture. */
  play(cue: Cue, count = 1): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master || this.muted || context.state !== 'running') return;
    const now = context.currentTime;
    for (let i = 0; i < count; i++) {
      recipe(cue)(context, master, now + i * HOP_SPACING_S);
    }
  }
}

function readMuted(storage: Storage | null): boolean {
  try {
    return storage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function browserContext(): AudioContext | null {
  const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/** One oscillator with a short envelope: it rises or falls to `to` and fades out. */
function tone(context: AudioContext, out: AudioNode, spec: Tone, at: number): void {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = spec.type;
  oscillator.frequency.setValueAtTime(spec.from, at);
  if (spec.to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(spec.to, at + spec.duration);
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(spec.gain, at + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + spec.duration);
  oscillator.connect(envelope).connect(out);
  oscillator.start(at);
  oscillator.stop(at + spec.duration + 0.02);
}

/** A burst of filtered noise: a click, a tap or a scatter of dice. The noise is made here, not loaded. */
function burst(context: AudioContext, out: AudioNode, frequency: number, at: number, duration: number, gain: number): void {
  const length = Math.floor(context.sampleRate * duration);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 1.2;
  envelope.gain.value = gain;
  source.connect(filter).connect(envelope).connect(out);
  source.start(at);
}

type Recipe = (context: AudioContext, out: AudioNode, at: number) => void;

/** The sounds, each a few notes or clicks built from oscillators and noise. */
const RECIPES: Record<Cue, Recipe> = {
  // Six tumbling clicks: the dice rattle and settle.
  dice: (context, out, at) => {
    for (let i = 0; i < 6; i++) burst(context, out, 2200 + i * 150, at + i * 0.045, 0.03, 0.5 * (1 - i / 9));
  },
  // A short rising blip: a token steps onto the next space.
  hop: (context, out, at) => tone(context, out, { type: 'sine', from: 480, to: 720, start: at, duration: 0.09, gain: 0.25 }, at),
  // A bright two-note chime: a street is bought.
  buy: (context, out, at) => {
    tone(context, out, { type: 'triangle', from: 660, start: at, duration: 0.14, gain: 0.3 }, at);
    tone(context, out, { type: 'triangle', from: 990, start: at + 0.12, duration: 0.22, gain: 0.3 }, at + 0.12);
  },
  // A falling coin pair: rent is handed over.
  rent: (context, out, at) => {
    tone(context, out, { type: 'square', from: 392, to: 262, start: at, duration: 0.16, gain: 0.08 }, at);
    tone(context, out, { type: 'triangle', from: 196, start: at + 0.14, duration: 0.14, gain: 0.25 }, at + 0.14);
  },
  // A soft thump and a tap: a house or a tube house goes up.
  build: (context, out, at) => {
    tone(context, out, { type: 'sine', from: 150, to: 55, start: at, duration: 0.2, gain: 0.4 }, at);
    burst(context, out, 1000, at, 0.02, 0.2);
  },
  // A rising pentatonic arpeggio: the Tết round begins.
  tet: (context, out, at) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => {
      const start = at + i * 0.13;
      tone(context, out, { type: 'triangle', from: frequency, start, duration: i === 3 ? 0.5 : 0.16, gain: 0.2 }, start);
    });
  },
};

function recipe(cue: Cue): Recipe {
  return RECIPES[cue];
}
