import { describe, expect, it, vi } from 'vitest';
import { GAME_DATA } from '../rules/game-data.ts';
import type { GameState } from '../rules/state.ts';
import { chooseBotAction } from '../sim/index.ts';
import { applyAction, createGame } from '../rules/index.ts';
import type { BoardEvent, BoardView } from '../render/view.ts';
import { Session, type BoardSink, type Notice, type SeatSetup } from './session.ts';
import { decodeGame, encodeGame, readSave, SAVE_KEY, SAVE_VERSION, writeSave } from './save.ts';

const BOT: SeatSetup = { bot: true, token: 'scooter' };
const SEATS: SeatSetup[] = [BOT, { bot: true, token: 'non-la' }, { bot: true, token: 'xich-lo' }];

const silentBoard: BoardSink = {
  sync: (_view: BoardView) => {},
  play: (_event: BoardEvent) => Promise.resolve(),
};

/** A plain in-memory Storage, as the browser gives one. */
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

/** Plays bot actions straight through the rules, as the session does, for `count` actions or until the game ends. */
function playBots(state: GameState, count: number): GameState {
  let current = state;
  for (let i = 0; i < count && !current.result; i++) {
    const outcome = applyAction(GAME_DATA, current, chooseBotAction(GAME_DATA, current));
    if (!outcome.ok) throw new Error(outcome.error);
    current = outcome.state;
  }
  return current;
}

async function until(done: () => boolean, limit = 200_000): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (done()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('the session did not reach the awaited state');
}

describe('a saved game', () => {
  it('carries on from the same state: the rules draw the same cards and dice after a reload', () => {
    const start = createGame(GAME_DATA, { seed: 42, playerCount: 3, bots: [true, true, true] });
    const uninterrupted = playBots(start, 400);

    const beforeReload = playBots(start, 150);
    const saved = decodeGame(encodeGame({ seats: SEATS, state: beforeReload, notices: [] }), GAME_DATA);
    expect(saved).not.toBeNull();
    const resumed = playBots(saved!.state, 250);

    expect(JSON.stringify(resumed)).toBe(JSON.stringify(uninterrupted));
  });

  it('a resumed session ends in the same state as an uninterrupted one', async () => {
    const straight = new Session({
      data: GAME_DATA,
      seats: SEATS,
      seed: 7,
      board: silentBoard,
      pause: () => Promise.resolve(),
      changed: () => {},
    });
    straight.start();
    await until(() => straight.state.result !== null);

    let lastSave = '';
    const first = new Session({
      data: GAME_DATA,
      seats: SEATS,
      seed: 7,
      board: silentBoard,
      pause: () => Promise.resolve(),
      changed: () => {},
      persist: (next) => {
        lastSave = encodeGame({ seats: SEATS, state: next.state, notices: next.notices });
      },
    });
    first.start();
    await until(() => first.stateVersion >= 150);
    first.stop();
    await new Promise((resolve) => setImmediate(resolve));

    const saved = decodeGame(lastSave, GAME_DATA);
    expect(saved).not.toBeNull();
    const second = new Session({
      data: GAME_DATA,
      seats: saved!.seats,
      seed: 0,
      resume: { state: saved!.state, notices: saved!.notices },
      board: silentBoard,
      pause: () => Promise.resolve(),
      changed: () => {},
    });
    second.start();
    await until(() => second.state.result !== null);

    expect(JSON.stringify(second.state)).toBe(JSON.stringify(straight.state));
  });

  it('keeps an undismissed card notice with its deck and place, and the card it names', () => {
    const state = createGame(GAME_DATA, { seed: 3, playerCount: 2, bots: [false, false] });
    const deck = Object.keys(GAME_DATA.decks)[0] as keyof typeof GAME_DATA.decks;
    const index = 2;
    const card = GAME_DATA.decks[deck][index]!;
    const notices: Notice[] = [
      { kind: 'card', player: 1, deck, index, card },
      { kind: 'out', player: 0 },
    ];
    const saved = decodeGame(encodeGame({ seats: [{ bot: false, token: 'scooter' }, { bot: false, token: 'non-la' }], state, notices }), GAME_DATA);
    expect(saved?.notices).toEqual([
      { kind: 'card', player: 1, deck, index, card },
      { kind: 'out', player: 0 },
    ]);
    expect(saved?.notices[0]).toMatchObject({ card });
  });

  it('a save from another version is ignored without an error', () => {
    const state = createGame(GAME_DATA, { seed: 1, playerCount: 2 });
    const text = encodeGame({ seats: [BOT, { bot: false, token: 'non-la' }], state, notices: [] });
    const other = JSON.stringify({ ...JSON.parse(text), version: SAVE_VERSION + 1 });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => decodeGame(other, GAME_DATA)).not.toThrow();
    expect(decodeGame(other, GAME_DATA)).toBeNull();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    error.mockRestore();
  });

  it('text that is not a save is ignored: not JSON, no version, or a broken state', () => {
    expect(decodeGame('{not json', GAME_DATA)).toBeNull();
    expect(decodeGame('[]', GAME_DATA)).toBeNull();
    expect(decodeGame(null, GAME_DATA)).toBeNull();
    const state = createGame(GAME_DATA, { seed: 1, playerCount: 2 });
    const broken = JSON.parse(encodeGame({ seats: [BOT, { bot: false, token: 'non-la' }], state, notices: [] }));
    broken.state.properties = [];
    expect(decodeGame(JSON.stringify(broken), GAME_DATA)).toBeNull();
    broken.state = state;
    broken.seats[0].token = 'not-a-token';
    expect(decodeGame(JSON.stringify(broken), GAME_DATA)).toBeNull();
  });

  it('is read from and written to storage; storage that fails does not stop the game', () => {
    const storage = memoryStorage();
    const state = createGame(GAME_DATA, { seed: 9, playerCount: 2 });
    writeSave(storage, { seats: [BOT, { bot: false, token: 'non-la' }], state, notices: [] });
    expect(storage.getItem(SAVE_KEY)).not.toBeNull();
    expect(readSave(storage, GAME_DATA)?.state).toEqual(state);

    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    } as unknown as Storage;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(readSave(broken, GAME_DATA)).toBeNull();
    expect(() => writeSave(broken, { seats: [BOT, BOT], state, notices: [] })).not.toThrow();
    warn.mockRestore();
  });
});
