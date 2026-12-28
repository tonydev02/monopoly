import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, getProperty } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import { errorOf, expectOk, newGame, withCharge, withPlayer, withProperty, withStage } from './fixtures.ts';

// Rule 1.11 (debt and going out) of monopoly/artifact:game-design.html.
// Space indices: 3 Trạm Thu Phí (50 to the bank), 4 Bùi Viện (Sài Gòn street), 7 Ga Sài Gòn (station),
// 1 Đường Hai Bà Trưng (Cần Thơ street). Dice [1, 2] land on 3; dice [1, 3] land on 4.

/** Two players. The turn player (`me`) has the given cash and the listed properties; `other` is the other one. */
function scene(cash: number, owned: Record<number, { level?: number; mortgaged?: boolean }> = {}) {
  let state = newGame(2);
  const me = state.turn.player;
  const other = state.seats.find((id) => id !== me) ?? 1;
  state = withPlayer(state, me, { cash, position: 0 });
  for (const [space, patch] of Object.entries(owned)) {
    state = withProperty(state, Number(space), {
      owner: me,
      buildLevel: patch.level ?? 0,
      mortgaged: patch.mortgaged ?? false,
    });
  }
  return { state, me, other };
}

describe('1.11 debt and going out', () => {
  it('1.11.1 a debt the cash cannot cover waits, and must be raised by selling or mortgaging', () => {
    const { state, me } = scene(30, { 7: {} });
    const indebt = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(indebt.charges).toHaveLength(1);
    expect(getPlayer(indebt, me).cash).toBe(30);
    expect(getPlayer(indebt, me).out).toBe(false);
  });

  it('1.11.1 while in debt, the only actions are selling and mortgaging', () => {
    const { state } = scene(30, { 7: {} });
    const indebt = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(errorOf(applyAction(GAME_DATA, indebt, { type: 'endTurn' }))).toMatch(/debt/);
  });

  it('1.11.2 when raising the money covers the debt, it is paid and the turn carries on', () => {
    const { state, me } = scene(30, { 7: {} });
    const indebt = expectOk(playDice(GAME_DATA, state, [1, 2]));
    const paid = expectOk(applyAction(GAME_DATA, indebt, { type: 'mortgage', space: 7 }));
    expect(paid.charges).toEqual([]);
    expect(getPlayer(paid, me).cash).toBe(30 + 100 - 50);
    expect(paid.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.11.2 a debt to another player is paid to that player once the money is raised', () => {
    const { state, me, other } = scene(10, { 7: {} });
    const owing = withStage(withCharge(state, { from: me, to: other, amount: 25, kind: 'rent' }), { kind: 'resolving', next: null });
    const paid = expectOk(applyAction(GAME_DATA, owing, { type: 'mortgage', space: 7 }));
    expect(getPlayer(paid, other).cash).toBe(1500 + 25);
    expect(getPlayer(paid, me).cash).toBe(10 + 100 - 25);
  });

  it('1.11.3 if everything sold and mortgaged would not cover the debt, the player is out at once', () => {
    const { state, me, other } = scene(30);
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, me).out).toBe(true);
    expect(getPlayer(after, me).cash).toBe(0);
    expect(getPlayer(after, other).cash).toBe(1500);
    expect(after.result).toEqual({ winner: other, reason: 'last-standing' });
  });

  it('1.11.3 going out to a player hands them the cash, the buildings’ sale money, and the properties', () => {
    // The owner's street 4 has a hotel, so the rent (780 tr) is more than everything the visitor can raise.
    const { state, me, other } = scene(10, { 1: { level: 1 } });
    const owned = withProperty(state, 4, { owner: other, buildLevel: 4 });
    const landed = expectOk(playDice(GAME_DATA, owned, [1, 3]));
    expect(getPlayer(landed, me).out).toBe(true);
    expect(getPlayer(landed, other).cash).toBe(1500 + 10 + 10);
    expect(getProperty(landed, 1)).toMatchObject({ owner: other, buildLevel: 0, mortgaged: false });
  });

  it('1.11.1 a debt to a player is raised by selling a level, then mortgaging, and then paid', () => {
    // Rent 25 is more than the cash of 0, but selling the stall and mortgaging the street covers it.
    const { state, me, other } = scene(0, { 1: { level: 1 } });
    const owing = withCharge(withStage(state, { kind: 'resolving', next: null }), { from: me, to: other, amount: 25, kind: 'rent' });
    const sold = expectOk(applyAction(GAME_DATA, owing, { type: 'sell', space: 1 }));
    expect(sold.charges).toHaveLength(1);
    const paid = expectOk(applyAction(GAME_DATA, sold, { type: 'mortgage', space: 1 }));
    expect(paid.charges).toEqual([]);
    expect(getPlayer(paid, other).cash).toBe(1500 + 25);
    expect(getPlayer(paid, me).cash).toBe(10 + 40 - 25);
  });

  it('1.11.3 properties handed to a player stay mortgaged', () => {
    const { state, other } = scene(10, { 7: { mortgaged: true } });
    const landed = expectOk(playDice(GAME_DATA, withProperty(state, 4, { owner: other }), [1, 3]));
    expect(getProperty(landed, 7)).toMatchObject({ owner: other, mortgaged: true });
  });

  it('1.11.3 going out to the bank returns properties to the bank, unowned and unmortgaged', () => {
    const { state, me } = scene(10, { 7: { mortgaged: true } });
    const landed = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(landed, me).out).toBe(true);
    expect(getProperty(landed, 7)).toMatchObject({ owner: null, mortgaged: false, buildLevel: 0 });
  });

  it('1.11.4 a player who is out takes no more turns, and the seat order closes up', () => {
    let state = newGame(3, 1);
    const [first, second, third] = state.seats as [number, number, number];
    state = withPlayer(state, first, { cash: 10, position: 0 });
    const out = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(out, first).out).toBe(true);
    expect(out.turn.player).toBe(second);

    const afterSecond = expectOk(applyAction(GAME_DATA, withStage(out, { kind: 'after' }), { type: 'endTurn' }));
    expect(afterSecond.turn.player).toBe(third);
    const wrapped = expectOk(applyAction(GAME_DATA, withStage(afterSecond, { kind: 'after' }), { type: 'endTurn' }));
    expect(wrapped.turn.player).toBe(second);
    expect(wrapped.round).toBe(2);
  });

  it('1.11.5 automatic liquidation sells building levels from the cheapest city, then mortgages, stopping when covered', () => {
    const { state, me } = scene(0, { 1: { level: 1 }, 7: {} });
    const owing = withStage(withCharge(state, { from: me, to: 'bank', amount: 50, kind: 'other' }), { kind: 'resolving', next: null });
    const paid = expectOk(applyAction(GAME_DATA, owing, { type: 'autoLiquidate' }));
    expect(getProperty(paid, 1)).toMatchObject({ buildLevel: 0, mortgaged: true });
    expect(getProperty(paid, 7)?.mortgaged).toBe(false);
    expect(paid.charges).toEqual([]);
    expect(getPlayer(paid, me).cash).toBe(10 + 40 - 50);
  });

  it('1.11.5 automatic liquidation stops as soon as the debt is covered', () => {
    const { state, me } = scene(40, { 1: { level: 1 }, 7: {} });
    const owing = withStage(withCharge(state, { from: me, to: 'bank', amount: 50, kind: 'other' }), { kind: 'resolving', next: null });
    const paid = expectOk(applyAction(GAME_DATA, owing, { type: 'autoLiquidate' }));
    expect(getProperty(paid, 1)).toMatchObject({ buildLevel: 0, mortgaged: false });
    expect(getProperty(paid, 7)?.mortgaged).toBe(false);
  });
});
