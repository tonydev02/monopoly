import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, type GameState } from './state.ts';
import { applyAction, type Action } from './turn.ts';
import { expectOk, newGame } from './fixtures.ts';

// A simple policy that always makes a legal choice, so a whole game can be played.
function chooseAction(state: GameState): Action {
  const stage = state.turn.stage;
  const me = getPlayer(state, state.turn.player);
  switch (stage.kind) {
    case 'road':
      return me.road === 'jam'
        ? { type: 'road', choice: me.cash >= 50 ? 'xe-om' : 'lose-roll' }
        : { type: 'road', choice: 'take-pass' };
    case 'roll':
      return { type: 'roll' };
    case 'buy': {
      const price = GAME_DATA.spaces[stage.space];
      const cost = price && 'price' in price ? price.price : 0;
      return me.cash >= cost ? { type: 'buy' } : { type: 'decline' };
    }
    case 'auction': {
      const { auction } = stage;
      const minimum = auction.high
        ? auction.high.amount + GAME_DATA.auction.minimumRaise
        : Math.ceil(priceOfSpace(auction.space) * GAME_DATA.auction.openingBidPercent / 100);
      const caller = getPlayer(state, auction.caller);
      return auction.high === null && caller.cash >= minimum
        ? { type: 'bid', amount: minimum }
        : { type: 'passBid' };
    }
    case 'after':
      return { type: 'endTurn' };
  }
}

function priceOfSpace(space: number): number {
  const entry = GAME_DATA.spaces[space];
  return entry && 'price' in entry ? entry.price : 0;
}

function playGame(seed: number, actions: number): GameState {
  let state = newGame(4, seed);
  for (let step = 0; step < actions; step++) {
    state = expectOk(applyAction(GAME_DATA, state, chooseAction(state)));
  }
  return state;
}

describe('the same seed replays the same game', () => {
  it('gives identical states after the same number of actions', () => {
    expect(playGame(2024, 400)).toEqual(playGame(2024, 400));
  });

  it('plays a real game: rolls, buys and turns pass', () => {
    const state = playGame(2024, 400);
    expect(state.properties.some((p) => p?.owner !== null && p?.owner !== undefined)).toBe(true);
    expect(state.round).toBeGreaterThan(1);
  });

  it('gives a different game from a different seed', () => {
    expect(playGame(2024, 400)).not.toEqual(playGame(2025, 400));
  });
});
