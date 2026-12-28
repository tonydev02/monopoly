import { describe, expect, it } from 'vitest';
import { createGame, type GameState } from '../rules/index.ts';
import { GAME_DATA } from '../rules/game-data.ts';
import { cueOfEvent, cuesOfAction } from './cues.ts';

function withCash(state: GameState, cash: readonly number[]): GameState {
  return { ...state, players: state.players.map((player, id) => ({ ...player, cash: cash[id] ?? player.cash })) };
}

describe('the sound of a board event', () => {
  it('maps each event to its cue, one hop per space walked', () => {
    expect(cueOfEvent({ kind: 'roll', seat: 0, dice: [3, 4] })).toEqual({ cue: 'dice', count: 1 });
    expect(cueOfEvent({ kind: 'move', seat: 0, path: [1, 2, 3] })).toEqual({ cue: 'hop', count: 3 });
    expect(cueOfEvent({ kind: 'move', seat: 0, path: [] })).toBeNull();
    expect(cueOfEvent({ kind: 'build', space: 1, level: 2 })).toEqual({ cue: 'build', count: 1 });
    expect(cueOfEvent({ kind: 'build', space: 1, level: 0 })).toBeNull();
    expect(cueOfEvent({ kind: 'round', round: 12, tet: true })).toEqual({ cue: 'tet', count: 1 });
    expect(cueOfEvent({ kind: 'round', round: 13, tet: false })).toBeNull();
    expect(cueOfEvent({ kind: 'out', seat: 1 })).toBeNull();
  });
});

describe('the sound of an action', () => {
  const state = createGame(GAME_DATA, { seed: 4, playerCount: 2 });

  it('a purchase is the buy cue', () => {
    expect(cuesOfAction(state, state, { type: 'buy' })).toEqual([{ cue: 'buy', count: 1 }]);
  });

  it('one player paying another is the rent cue', () => {
    const before = withCash(state, [1500, 1500]);
    const after = withCash(state, [1450, 1550]);
    expect(cuesOfAction(before, after, { type: 'endTurn' })).toEqual([{ cue: 'rent', count: 1 }]);
  });

  it('a payment to the bank, or money paid between players by a trade, is not rent', () => {
    const before = withCash(state, [1500, 1500]);
    expect(cuesOfAction(before, withCash(state, [1450, 1500]), { type: 'endTurn' })).toEqual([]);
    expect(cuesOfAction(before, withCash(state, [1450, 1550]), { type: 'answerTrade', accept: true })).toEqual([]);
  });
});
