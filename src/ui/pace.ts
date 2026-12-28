// The speed of the bots' turns: normal, fast or skip. The choice is remembered in this browser, like the mute switch
// (sound.ts). A page address with `?pace=skip` (or fast, normal) sets it for that page: the browser checks use it to
// run without waiting. Under reduced motion the pause stays; only the motion is dropped (motion.ts).

export type PaceKind = 'normal' | 'fast' | 'skip';

export const PACE_KEY = 'pho-phuong.pace';
export const PACE_KINDS: readonly PaceKind[] = ['normal', 'fast', 'skip'];
/** The pause after each bot step, in milliseconds. Skip waits for nothing. */
export const PACE_MS: Readonly<Record<PaceKind, number>> = { normal: 900, fast: 300, skip: 0 };

export function isPaceKind(value: unknown): value is PaceKind {
  return typeof value === 'string' && (PACE_KINDS as readonly string[]).includes(value);
}

export class Pace {
  private kind: PaceKind;
  private readonly storage: Storage | null;
  private readonly listeners = new Set<() => void>();

  /** `override` is the page's own choice (`?pace=`); it is used for this page and is not written to storage. */
  constructor(storage: Storage | null, override: string | null = null) {
    this.storage = storage;
    this.kind = isPaceKind(override) ? override : readStored(storage);
  }

  get current(): PaceKind {
    return this.kind;
  }

  /** The pause after a bot step, in milliseconds. */
  get ms(): number {
    return PACE_MS[this.kind];
  }

  /** Sets the speed, remembers it in this browser, and tells the listeners. */
  set(kind: PaceKind): void {
    if (kind === this.kind) return;
    this.kind = kind;
    try {
      this.storage?.setItem(PACE_KEY, kind);
    } catch {
      // not remembered; the choice still applies to this page
    }
    for (const listener of this.listeners) listener();
  }

  /** Calls `listener` after each change of speed. */
  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }
}

function readStored(storage: Storage | null): PaceKind {
  try {
    const value = storage?.getItem(PACE_KEY);
    return isPaceKind(value) ? value : 'normal';
  } catch {
    return 'normal';
  }
}
