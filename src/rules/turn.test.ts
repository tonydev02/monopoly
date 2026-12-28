import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { applyAction, playDice } from './turn.ts';
import { getPlayer } from './state.ts';
import { errorOf, expectOk, newGame, withPlayer, withStage } from './fixtures.ts';

// Rule 1.2 (a turn) of monopoly/artifact:game-design.html.
// Business steps (2 and 6) are rules 1.6 to 1.8, which are not in this Issue,
// so these tests cover only the parts of the turn that move and resolve dice.

describe('1.2 a turn', () => {
  it('1.2.1 a player held by Kẹt Xe settles it before rolling', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { road: 'jam' });
    state = withStage(state, { kind: 'road' });
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'roll' }))).toMatch(/roll/i);
    expect(expectOk(applyAction(GAME_DATA, state, { type: 'road', choice: 'xe-om' })).turn.stage)
      .toEqual({ kind: 'roll', dice: 2 });
  });

  it('1.2.3 rolls two dice and moves by their total', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [2, 4]));
    expect(getPlayer(after, me).position).toBe(6);
  });

  it('1.2.3 rolls one die when the Hải Vân pass sends the player through with one die', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 0 });
    state = withStage(state, { kind: 'roll', dice: 1 });
    const after = expectOk(playDice(GAME_DATA, state, [4]));
    expect(getPlayer(after, me).position).toBe(4);
  });

  it('1.2.5 doubles give one extra roll', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 12 });
    const afterDoubles = expectOk(playDice(GAME_DATA, state, [3, 3]));
    expect(afterDoubles.turn.stage).toEqual({ kind: 'roll', dice: 2 });
    const afterExtra = expectOk(playDice(GAME_DATA, afterDoubles, [1, 2]));
    expect(afterExtra.turn.stage).toEqual({ kind: 'after' });
    expect(afterExtra.turn.rolls).toBe(2);
  });

  it('1.2.5 a non-doubles roll gives no extra roll', () => {
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { position: 12 });
    const after = expectOk(playDice(GAME_DATA, state, [5, 1])); // 12 to 18, Trạm Dừng Chân
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.2.5 only one extra roll per turn, whatever the second roll shows', () => {
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { position: 12 });
    const extra = expectOk(playDice(GAME_DATA, expectOk(playDice(GAME_DATA, state, [3, 3])), [6, 6]));
    expect(extra.turn.stage).toEqual({ kind: 'after' });
    expect(extra.turn.rolls).toBe(2);
  });

  it('1.2.5 no extra roll when this turn movement ended on Kẹt Xe', () => {
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { position: 3 });
    const after = expectOk(playDice(GAME_DATA, state, [3, 3]));
    expect(getPlayer(after, state.turn.player).position).toBe(9);
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.2.5 one die cannot be doubles, so it gives no extra roll', () => {
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { position: 12 });
    state = withStage(state, { kind: 'roll', dice: 1 });
    const after = expectOk(playDice(GAME_DATA, state, [6]));
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.2.6 refuses to end the turn before the roll has been resolved', () => {
    const state = newGame(2);
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'endTurn' }))).toMatch(/end/i);
  });

  it('1.2.6 ends the turn and passes the dice to the next seat', () => {
    let state = newGame(2);
    const first = state.turn.player;
    state = withPlayer(state, first, { position: 12 });
    state = withStage(state, { kind: 'after' });
    const next = expectOk(applyAction(GAME_DATA, state, { type: 'endTurn' }));
    expect(next.turn.player).toBe(state.seats[1]);
    expect(next.turn.stage).toEqual({ kind: 'roll', dice: 2 });
  });
});
