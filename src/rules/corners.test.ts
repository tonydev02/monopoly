import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import {
  errorOf,
  expectOk,
  newGame,
  withPlayer,
  withProperty,
  withStage,
} from './fixtures.ts';

// Rule 1.9 (the four corners) of monopoly/artifact:game-design.html.
// Space 9 Kẹt Xe, 18 Trạm Dừng Chân, 27 Đèo Hải Vân, 0 Khởi Hành.

describe('1.9 the four corners', () => {
  it('1.9 Khởi Hành pays 150 tr when a move lands on it', () => {
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { position: 30 });
    state = withProperty(state, 1, { owner: state.turn.player });
    const after = expectOk(playDice(GAME_DATA, state, [3, 3]));
    expect(getPlayer(after, state.turn.player).position).toBe(0);
    expect(getPlayer(after, state.turn.player).cash).toBe(1500 + 150);
  });

  it('1.9 Khởi Hành pays 150 tr once when a move passes it', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 33 });
    state = withProperty(state, 1, { owner: me });
    const after = expectOk(playDice(GAME_DATA, state, [2, 2]));
    expect(getPlayer(after, me).position).toBe(1);
    expect(getPlayer(after, me).cash).toBe(1500 + 150);
  });

  it('1.9 a move that does not pass or land on Khởi Hành pays no salary', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 20 });
    state = withProperty(state, 23, { owner: me });
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, me).cash).toBe(1500);
  });

  it('1.9 Kẹt Xe ends the movement and holds the player for the next turn', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [4, 5]));
    expect(getPlayer(after, me).position).toBe(9);
    expect(getPlayer(after, me).road).toBe('jam');
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.9 Kẹt Xe: paying 50 tr for a xe ôm frees the player to play a normal turn', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { road: 'jam' });
    state = withStage(state, { kind: 'road' });
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'road', choice: 'xe-om' }));
    expect(getPlayer(after, me).cash).toBe(1500 - 50);
    expect(getPlayer(after, me).road).toBe('none');
    expect(after.turn.stage).toEqual({ kind: 'roll', dice: 2 });
  });

  it('1.9 Kẹt Xe: losing the roll frees the player, who may still do business but not roll', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { road: 'jam' });
    state = withStage(state, { kind: 'road' });
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'road', choice: 'lose-roll' }));
    expect(getPlayer(after, me).cash).toBe(1500);
    expect(getPlayer(after, me).road).toBe('none');
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.9 Kẹt Xe: the tunnel option is refused for a player held by the traffic jam', () => {
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { road: 'jam' });
    state = withStage(state, { kind: 'road' });
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'road', choice: 'tunnel' }))).toMatch(
      /road|option|choice/i,
    );
  });

  it('1.9 Trạm Dừng Chân does nothing', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 12 });
    const after = expectOk(playDice(GAME_DATA, state, [3, 3]));
    expect(getPlayer(after, me).position).toBe(18);
    expect(getPlayer(after, me).cash).toBe(1500);
    expect(getPlayer(after, me).road).toBe('none');
  });

  it('1.9 Đèo Hải Vân ends the movement and slows the player for the next turn', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 20 });
    const after = expectOk(playDice(GAME_DATA, state, [3, 4]));
    expect(getPlayer(after, me).position).toBe(27);
    expect(getPlayer(after, me).road).toBe('pass');
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.9 Đèo Hải Vân: taking the pass rolls one die next turn and frees the player', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { road: 'pass' });
    state = withStage(state, { kind: 'road' });
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'road', choice: 'take-pass' }));
    expect(after.turn.stage).toEqual({ kind: 'roll', dice: 1 });
    expect(getPlayer(after, me).road).toBe('none');
    expect(getPlayer(after, me).cash).toBe(1500);
  });

  it('1.9 Đèo Hải Vân: paying 50 tr for the tunnel rolls two dice and frees the player', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { road: 'pass' });
    state = withStage(state, { kind: 'road' });
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'road', choice: 'tunnel' }));
    expect(after.turn.stage).toEqual({ kind: 'roll', dice: 2 });
    expect(getPlayer(after, me).road).toBe('none');
    expect(getPlayer(after, me).cash).toBe(1500 - 50);
  });

});
