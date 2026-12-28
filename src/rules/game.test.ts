import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { applyAction } from './turn.ts';
import { chooseAction, expectOk, newGame } from './fixtures.ts';

// A whole game, played to its end through the rules module alone (the Issue's done test).
// The policy in fixtures.ts makes only legal choices: it buys what it can afford, builds where it can, and
// pays debts by automatic liquidation or a kept card. The round cap (rule 1.12) guarantees the game ends.

const MAX_ACTIONS = 200_000;

describe('a whole game through the rules', () => {
  it.each([
    [4, 1],
    [4, 2],
    [3, 7],
    [2, 11],
  ])('plays %i players, seed %i, to its end', (playerCount, seed) => {
    let state = newGame(playerCount, seed);
    let actions = 0;
    while (!state.result) {
      if (++actions > MAX_ACTIONS) throw new Error('the game did not end');
      state = expectOk(applyAction(GAME_DATA, state, chooseAction(state)));
    }
    const { result } = state;
    expect(state.seats).toContain(result?.winner);
    expect(['last-standing', 'round-cap']).toContain(result?.reason);
    if (result?.reason === 'round-cap') expect(state.round).toBe(GAME_DATA.roundCap + 1);
    if (result?.reason === 'last-standing') {
      expect(state.players.filter((player) => !player.out)).toHaveLength(1);
    }
    for (const player of state.players) expect(player.cash).toBeGreaterThanOrEqual(0);
  });
});
