import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, getProperty, type GameState } from './state.ts';
import { rentDue } from './rent.ts';
import { applyAction, type Action } from './turn.ts';
import { errorOf, expectOk, newGame, withPlayer, withProperty, withStage } from './fixtures.ts';

// Rule 1.7 (mortgage) of monopoly/artifact:game-design.html. Space indices: Cần Thơ streets 1 and 2,
// Sài Gòn streets 4, 6 and 8, station Ga Sài Gòn 7.

/** The turn player owns the listed spaces; the rest belong to nobody. */
function own(spaces: Record<number, number>): GameState {
  let state = newGame(2);
  const me = state.turn.player;
  for (const [space, level] of Object.entries(spaces)) {
    state = withProperty(state, Number(space), { owner: me, buildLevel: level });
  }
  return state;
}

const price = (space: number, field: 'mortgage' | 'redeem'): number => {
  const entry = GAME_DATA.spaces[space];
  if (!entry || !('mortgage' in entry)) throw new Error(`space ${space} has no mortgage value`);
  return entry[field];
};
const mortgageAction = (space: number): Action => ({ type: 'mortgage', space });
const redeemAction = (space: number): Action => ({ type: 'redeem', space });

describe('1.7 mortgage', () => {
  it('1.7.1 a mortgage pays half the price from the bank and leaves the property mortgaged', () => {
    const state = own({ 7: 0 });
    const after = expectOk(applyAction(GAME_DATA, state, mortgageAction(7)));
    expect(getProperty(after, 7)?.mortgaged).toBe(true);
    expect(getPlayer(after, state.turn.player).cash).toBe(1500 + price(7, 'mortgage'));
    expect(price(7, 'mortgage')).toBe(100);
  });

  it('1.7.1 a street can be mortgaged only when no street you own in its city has a building', () => {
    const state = own({ 4: 0, 6: 1 });
    expect(errorOf(applyAction(GAME_DATA, state, mortgageAction(4)))).toMatch(/building/);
  });

  it('1.7.1 a street can be mortgaged when the other streets you own in its city are empty', () => {
    const state = own({ 4: 0, 6: 0 });
    expect(getProperty(expectOk(applyAction(GAME_DATA, state, mortgageAction(4))), 4)?.mortgaged).toBe(true);
  });

  it('1.7.1 a mortgage is made in business steps, or at the buy step to raise cash', () => {
    const atBuy = withStage(own({ 7: 0 }), { kind: 'buy', space: 15 });
    expect(getProperty(expectOk(applyAction(GAME_DATA, atBuy, mortgageAction(7))), 7)?.mortgaged).toBe(true);
    const between = withStage(own({ 7: 0 }), { kind: 'roll', dice: 2 });
    const rolled = { ...between, turn: { ...between.turn, rolls: 1 } };
    expect(errorOf(applyAction(GAME_DATA, rolled, mortgageAction(7)))).toMatch(/business/);
  });

  it('1.7.1 a mortgaged property cannot be mortgaged again, and one you do not own cannot be mortgaged', () => {
    const state = withProperty(own({ 7: 0 }), 7, { mortgaged: true });
    expect(errorOf(applyAction(GAME_DATA, state, mortgageAction(7)))).toMatch(/mortgaged/);
    const theirs = withProperty(newGame(2), 7, { owner: newGame(2).seats[1] ?? 1 });
    expect(errorOf(applyAction(GAME_DATA, theirs, mortgageAction(7)))).toMatch(/own/);
  });

  it('1.7.2 a mortgaged street stops its city counting as wholly owned, so no tube house', () => {
    let state = own({ 4: 0, 6: 0, 8: 0 });
    state = expectOk(applyAction(GAME_DATA, state, mortgageAction(8)));
    state = expectOk(applyAction(GAME_DATA, state, { type: 'build', space: 4 }));
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'build', space: 4 }))).toMatch(/whole city/);
  });

  it('1.7.2 a mortgaged property charges no rent to a visitor', () => {
    const state = withProperty(own({}), 7, { owner: newGame(2).seats[1] ?? 1, mortgaged: true });
    expect(rentDue(GAME_DATA, state, state.turn.player, 7)).toBe(0);
  });
});

describe('1.7.3 redeeming', () => {
  it('1.7.3 a redemption costs 60% of the price, paid on your turn', () => {
    const state = withPlayer(withProperty(own({ 7: 0 }), 7, { mortgaged: true }), newGame(2).turn.player, {});
    const after = expectOk(applyAction(GAME_DATA, state, redeemAction(7)));
    expect(getProperty(after, 7)?.mortgaged).toBe(false);
    expect(getPlayer(after, state.turn.player).cash).toBe(1500 - price(7, 'redeem'));
    expect(price(7, 'redeem')).toBe(120);
  });

  it('1.7.3 a redemption needs the cash, and is not made at the buy step', () => {
    const poor = withPlayer(withProperty(own({ 7: 0 }), 7, { mortgaged: true }), own({}).turn.player, { cash: 50 });
    expect(errorOf(applyAction(GAME_DATA, poor, redeemAction(7)))).toMatch(/cash/);
    const atBuy = withStage(withProperty(own({ 7: 0 }), 7, { mortgaged: true }), { kind: 'buy', space: 15 });
    expect(errorOf(applyAction(GAME_DATA, atBuy, redeemAction(7)))).toMatch(/business/);
  });
});
