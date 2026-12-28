import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import type { GameState } from './state.ts';
import { applyAction } from './turn.ts';
import { chooseAction, expectOk, newGame } from './fixtures.ts';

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
