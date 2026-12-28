import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { isTetRound } from './calendar.ts';
import { getPlayer } from './state.ts';
import { applyAction } from './turn.ts';
import { expectOk, newGame, withRound, withStage } from './fixtures.ts';

// Rule 1.5 (the Tết calendar) and the round count of rule 1.1 item 5.

describe('1.5 the Tết calendar', () => {
  it('1.5.1 Tết falls in rounds 12, 24, 36, 48 and 60 only', () => {
    const tetRounds = Array.from({ length: 60 }, (_, i) => i + 1).filter((round) =>
      isTetRound(GAME_DATA, round),
    );
    expect(tetRounds).toEqual([12, 24, 36, 48, 60]);
  });

  it('1.5.2 every player collects the 100 tr Tết bonus when a Tết round starts, before the first turn', () => {
    let state = withRound(newGame(3), 11);
    const [first, second, last] = state.seats as [number, number, number];
    state = withStage(state, { kind: 'after' });
    state = { ...state, seatIndex: 2, turn: { ...state.turn, player: last } };
    const next = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(next.round).toBe(12);
    expect(next.turn.player).toBe(first);
    for (const id of [first, second, last]) {
      expect(getPlayer(next, id).cash).toBe(1500 + 100);
    }
  });

  it('1.5.2 no bonus is paid when a round that is not Tết starts', () => {
    let state = withRound(newGame(2), 12);
    state = { ...state, seatIndex: 1, turn: { ...state.turn, player: state.seats[1]! } };
    state = withStage(state, { kind: 'after' });
    const next = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(next.round).toBe(13);
    for (const player of next.players) {
      expect(player.cash).toBe(1500);
    }
  });

  it('1.5.2 no bonus is paid in round 1', () => {
    const state = newGame(2);
    for (const player of state.players) {
      expect(player.cash).toBe(1500);
    }
  });

  it('1.1.5 a round ends only when every player has finished one turn', () => {
    let state = withRound(newGame(2), 11);
    state = withStage(state, { kind: 'after' });
    const afterFirst = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(afterFirst.round).toBe(11);
    const finish = withStage(afterFirst, { kind: 'after' });
    const afterSecond = expectOk(applyAction(GAME_DATA, finish, { type: 'endTurn' }));
    expect(afterSecond.round).toBe(12);
  });
});
