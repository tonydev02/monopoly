import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, type GameState } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import { errorOf, expectOk, newGame, withPlayer, withProperty, withStage } from './fixtures.ts';

// Rule 1.8 item 4 (the Thống Nhất train) of monopoly/artifact:game-design.html.
// Stations: 7 Sài Gòn, 15 Nha Trang, 24 Đà Nẵng, 31 Hà Nội.

/** The turn player stands on `position` and owns the listed stations (not mortgaged unless said). */
function riding(position: number, owned: number[], mortgaged: number[] = []): GameState {
  let state = newGame(2);
  const me = state.turn.player;
  state = withPlayer(state, me, { position });
  for (const space of owned) {
    state = withProperty(state, space, { owner: me, mortgaged: mortgaged.includes(space) });
  }
  return state;
}

describe('1.8.4 the Thống Nhất train', () => {
  it('1.8.4 landing on a station you own offers a ride to another unmortgaged station you own', () => {
    const landed = expectOk(playDice(GAME_DATA, riding(0, [7, 15]), [3, 4]));
    expect(landed.turn.stage).toEqual({ kind: 'ride' });
    const moved = expectOk(applyAction(GAME_DATA, landed, { type: 'ride', space: 15 }));
    expect(getPlayer(moved, moved.turn.player).position).toBe(15);
    expect(getPlayer(moved, moved.turn.player).cash).toBe(1500);
    expect(moved.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.8.4 the ride collects the salary when the way passes Khởi Hành', () => {
    const landed = expectOk(playDice(GAME_DATA, riding(25, [31, 7]), [2, 4]));
    const moved = expectOk(applyAction(GAME_DATA, landed, { type: 'ride', space: 7 }));
    expect(getPlayer(moved, moved.turn.player).position).toBe(7);
    expect(getPlayer(moved, moved.turn.player).cash).toBe(1500 + 150);
  });

  it('1.8.4 nothing further happens at the station you arrive at', () => {
    const landed = expectOk(playDice(GAME_DATA, riding(0, [7, 15]), [3, 4]));
    const moved = expectOk(applyAction(GAME_DATA, landed, { type: 'ride', space: 15 }));
    expect(moved.turn.stage).toEqual({ kind: 'after' });
    expect(moved.charges).toEqual([]);
  });

  it('1.8.4 you may stay where you are instead of riding', () => {
    const landed = expectOk(playDice(GAME_DATA, riding(0, [7, 15]), [3, 4]));
    const stayed = expectOk(applyAction(GAME_DATA, landed, { type: 'stay' }));
    expect(getPlayer(stayed, stayed.turn.player).position).toBe(7);
    expect(stayed.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.8.4 the ride goes only to a station you own and have not mortgaged', () => {
    const mortgaged = withStage(riding(0, [7, 15], [15]), { kind: 'ride' });
    expect(errorOf(applyAction(GAME_DATA, mortgaged, { type: 'ride', space: 15 }))).toMatch(/mortgaged/);
    const base = riding(0, [7]);
    const theirs = withStage(withProperty(base, 15, { owner: base.seats.find((id) => id !== base.turn.player) ?? 1 }), { kind: 'ride' });
    expect(errorOf(applyAction(GAME_DATA, theirs, { type: 'ride', space: 15 }))).toMatch(/own/);
  });

  it('1.8.4 no ride is offered when you own no other unmortgaged station', () => {
    const landed = expectOk(playDice(GAME_DATA, riding(0, [7]), [3, 4]));
    expect(landed.turn.stage.kind).toBe('after');
  });
});
