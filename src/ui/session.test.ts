import { describe, expect, it } from 'vitest';
import { applyAction, createGame, type GameState } from '../rules/index.ts';
import { GAME_DATA } from '../rules/game-data.ts';
import { chooseBotAction } from '../sim/index.ts';
import type { BoardEvent, BoardView } from '../render/view.ts';
import { drawnCard, Session, type BoardSink, type SeatSetup } from './session.ts';
import { legalMoves } from './legal.ts';

const noPause = () => Promise.resolve();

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

function sessionWith(seats: SeatSetup[], seed = 1): Session {
  return new Session({
    data: GAME_DATA,
    seats,
    seed,
    board: silentBoard(),
    pause: noPause,
    changed: () => {},
  });
}

const BOT: SeatSetup = { bot: true, token: 'scooter' };
const HUMAN: SeatSetup = { bot: false, token: 'scooter' };

describe('Session with bots only', () => {
  for (const [players, seed] of [
    [2, 1],
    [3, 2],
    [4, 3],
  ] as const) {
    it(`plays a ${players}-player game to its end`, async () => {
      const seats = Array.from({ length: players }, () => BOT);
      const session = sessionWith(seats, seed);
      session.start();
      await until(() => session.state.result !== null);
      expect(session.state.result).not.toBeNull();
    });
  }
});

describe('Session with a person', () => {
  it('waits for the person, then plays the rules step they send', async () => {
    const session = sessionWith([HUMAN, BOT], 4);
    session.start();
    await until(() => session.humanTurn);
    const before = session.state;
    expect(session.decider().role).toBe('turn');
    expect(session.act({ type: 'endTurn' }).ok).toBe(false); // not legal before the first roll
    const version = session.stateVersion;
    const rolled = session.act({ type: 'roll' });
    expect(rolled.ok).toBe(true);
    expect(session.state).not.toBe(before);
    expect(session.stateVersion).toBe(version + 1);
  });

  it('refuses a person action while a bot is to act', () => {
    const session = sessionWith([BOT, HUMAN], 5);
    // Seating is shuffled by the seed, so look up who acts first rather than assume it.
    if (session.isBot(session.decider().player)) {
      expect(session.humanTurn).toBe(false);
      expect(session.act({ type: 'roll' }).ok).toBe(false);
    }
  });
});

describe('drawnCard', () => {
  it('reports a card whenever a card space is the turn player\'s stop, and the pile it came from shrinks', () => {
    for (const seed of [1, 2, 3]) {
      let state: GameState = createGame(GAME_DATA, {
        seed,
        playerCount: 3,
        bots: [true, true, true],
      });
      let draws = 0;
      for (let step = 0; step < 3000 && !state.result; step++) {
        const action = chooseBotAction(GAME_DATA, state);
        const outcome = applyAction(GAME_DATA, state, action);
        if (!outcome.ok) throw new Error(outcome.error);
        const player = state.turn.player;
        // A card can move the player on from the card space, so only the stop after the action is checked here.
        const stop = outcome.state.players[player]?.position;
        const moved = stop !== state.players[player]?.position;
        const drawn = drawnCard(GAME_DATA, state, outcome.state);
        if (moved && stop !== undefined && GAME_DATA.spaces[stop]?.kind === 'deck') {
          expect(drawn, `seed ${seed} step ${step}`).not.toBeNull();
        }
        if (drawn) {
          draws += 1;
          // An empty pile is reshuffled from its discards first, so the new pile is the discards less the card drawn.
          const piles = state.decks[drawn.deck];
          const expected = piles.draw.length > 0 ? piles.draw.length - 1 : piles.discard.length - 1;
          expect(outcome.state.decks[drawn.deck].draw.length, `seed ${seed} step ${step}`).toBe(expected);
          expect(GAME_DATA.decks[drawn.deck][drawn.index]).toBeDefined();
        }
        state = outcome.state;
      }
      expect(draws).toBeGreaterThan(0);
    }
  });
});

describe('legalMoves', () => {
  it('offers a roll and no end of turn at the start of a turn', () => {
    const state = createGame(GAME_DATA, { seed: 1, playerCount: 2 });
    const moves = legalMoves(GAME_DATA, state);
    expect(moves.roll).toBe(true);
    expect(moves.endTurn).toBe(false);
    expect(moves.buy).toBe(false);
    expect(moves.build).toEqual([]);
    expect(moves.trade).toBe(true);
  });

  it('gives the minimum bid from the auction settings, before any bid', () => {
    const state = createGame(GAME_DATA, { seed: 1, playerCount: 2 });
    const auctionState: GameState = {
      ...state,
      turn: { ...state.turn, stage: { kind: 'auction', auction: { space: 1, caller: 0, passed: [], high: null } } },
    };
    // Space 1 costs 80 tr; the opening bid is 50% of the price.
    expect(legalMoves(GAME_DATA, auctionState).bidMinimum).toBe(40);
  });
});
