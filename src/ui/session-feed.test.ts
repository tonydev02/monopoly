import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../rules/game-data.ts';
import type { BoardEvent, BoardView } from '../render/view.ts';
import { Session, type BoardSink, type SeatSetup } from './session.ts';

function silentBoard(): BoardSink {
  return {
    sync: (_view: BoardView) => {},
    play: (_event: BoardEvent) => Promise.resolve(),
  };
}

/** Waits (in macrotasks, so the session's promise chain runs) until `done` is true, or fails after many turns. */
async function until(done: () => boolean, limit = 200_000): Promise<void> {
  for (let i = 0; i < limit; i++) {
    if (done()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('the session did not reach the awaited state');
}

const HUMAN: SeatSetup = { bot: false, token: 'scooter' };
const BOT: SeatSetup = { bot: true, token: 'non-la' };

describe('the feed of a session', () => {
  it('gains a line for a person\'s roll, and remembers the dice', async () => {
    const session = new Session({
      data: GAME_DATA,
      seats: [HUMAN, BOT],
      seed: 4,
      board: silentBoard(),
      pause: () => Promise.resolve(),
      changed: () => {},
    });
    session.start();
    await until(() => session.humanTurn);
    expect(session.feed).toHaveLength(0);
    expect(session.lastRoll).toBeNull();
    session.act({ type: 'roll' });
    expect(session.feed.length).toBeGreaterThan(0);
    expect(session.feed[0]).toMatchObject({ kind: 'roll', seat: 0 });
    const roll = session.lastRoll;
    expect(roll?.seat).toBe(0);
    expect(roll?.dice).toHaveLength(2);
    session.stop();
  });

  it('keeps the cash changes of the last step, for the chips beside each cash', async () => {
    const session = new Session({
      data: GAME_DATA,
      seats: [HUMAN, BOT],
      seed: 4,
      board: silentBoard(),
      pause: () => Promise.resolve(),
      changed: () => {},
    });
    session.start();
    await until(() => session.humanTurn);
    const cashBefore = session.state.players.map((player) => player.cash);
    session.act({ type: 'roll' });
    // The notes are the cash the last step changed, seat by seat, and nothing for a seat whose cash stayed.
    const expected = new Map<number, number>();
    session.state.players.forEach((player, seat) => {
      const change = player.cash - (cashBefore[seat] ?? player.cash);
      if (change !== 0) expected.set(seat, change);
    });
    expect([...session.cashNotes.entries()].sort()).toEqual([...expected.entries()].sort());
    session.stop();
  });

  it('asks for the pause before each bot step, and skips it when the pace says none', async () => {
    const asked: number[] = [];
    let pauses = 0;
    const session = new Session({
      data: GAME_DATA,
      seats: [BOT, BOT],
      seed: 2,
      board: silentBoard(),
      pause: () => {
        pauses += 1;
        return Promise.resolve();
      },
      changed: () => {},
      botPauseMs: () => {
        asked.push(0);
        return 0;
      },
    });
    session.start();
    await until(() => session.state.result !== null);
    expect(asked.length).toBeGreaterThan(0);
    expect(pauses).toBe(0);
  });

  it('keeps no more lines than the limit', async () => {
    const session = new Session({
      data: GAME_DATA,
      seats: [BOT, BOT, BOT],
      seed: 7,
      board: silentBoard(),
      pause: () => Promise.resolve(),
      changed: () => {},
    });
    session.start();
    await until(() => session.state.result !== null);
    expect(session.feed.length).toBeLessThanOrEqual(200);
    expect(session.feed.at(-1)?.kind).toBe('end');
    // The total keeps counting past the cap, so the feed's count can still show that new lines arrived.
    expect(session.feedTotal).toBeGreaterThan(session.feed.length);
  });
});
