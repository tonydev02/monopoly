import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, getProperty, type GameState } from './state.ts';
import { applyAction, type Action } from './turn.ts';
import {
  errorOf,
  expectOk,
  newGame,
  withPlayer,
  withProperty,
  withRound,
  withStage,
  withTurn,
} from './fixtures.ts';

// Rule 1.6 (building and selling) and rule 1.5 item 3 (no building in a Tết round) of
// monopoly/artifact:game-design.html. Business steps 2 and 6 of rule 1.2 are the only times to build.
// Space indices: Sài Gòn is 4, 6 and 8; Cần Thơ is 1 and 2; Huế is 28 and 29.

/** The turn player owns the listed spaces at the listed build levels. Round 2 is not a Tết round. */
function own(levels: Record<number, number>, round = 2): GameState {
  let state = newGame(2);
  const me = state.turn.player;
  for (const [space, level] of Object.entries(levels)) {
    state = withProperty(state, Number(space), { owner: me, buildLevel: level });
  }
  return withRound(state, round);
}

/** The other player owns the listed spaces. */
function theirs(state: GameState, spaces: number[]): GameState {
  const other = state.seats.find((id) => id !== state.turn.player) ?? 0;
  return spaces.reduce((s, space) => withProperty(s, space, { owner: other }), state);
}

function streetCost(space: number, level: number): number {
  const entry = GAME_DATA.spaces[space];
  if (!entry || entry.kind !== 'street') throw new Error(`space ${space} is not a street`);
  return level === 1 ? entry.stallCost : entry.floorCost;
}

const build = (space: number): Action => ({ type: 'build', space });
const sell = (space: number): Action => ({ type: 'sell', space });

describe('1.6 building', () => {
  it('1.6.1 a stall on a street you own costs the stall cost, built in business step 2', () => {
    const state = own({ 1: 0 });
    const after = expectOk(applyAction(GAME_DATA, state, build(1)));
    expect(getProperty(after, 1)?.buildLevel).toBe(1);
    expect(getPlayer(after, state.turn.player).cash).toBe(1500 - streetCost(1, 1));
  });

  it('1.6.1 building is allowed in business step 6, after the last roll', () => {
    const state = withStage(own({ 1: 0 }), { kind: 'after' });
    expect(getProperty(expectOk(applyAction(GAME_DATA, state, build(1))), 1)?.buildLevel).toBe(1);
  });

  it('1.6.1 nothing is built between rolls (not in business step 2 or 6)', () => {
    const state = withTurn(own({ 1: 0 }), { rolls: 1 });
    expect(errorOf(applyAction(GAME_DATA, state, build(1)))).toMatch(/business/);
  });

  it('1.6.1 nothing is built while a purchase is waiting', () => {
    const state = withStage(own({ 1: 0 }), { kind: 'buy', space: 1 });
    expect(errorOf(applyAction(GAME_DATA, state, build(1)))).toMatch(/business/);
  });

  it('1.6.1 a mortgaged street cannot be built on', () => {
    const state = withProperty(own({ 1: 0 }), 1, { mortgaged: true });
    expect(errorOf(applyAction(GAME_DATA, state, build(1)))).toMatch(/mortgaged/);
  });

  it('1.6.1 a street you do not own cannot be built on', () => {
    const state = theirs(own({}), [1]);
    expect(errorOf(applyAction(GAME_DATA, state, build(1)))).toMatch(/own/);
  });

  it('1.6.1 a tube house needs the whole city; without it the build is refused', () => {
    const state = own({ 4: 1 });
    expect(errorOf(applyAction(GAME_DATA, state, build(4)))).toMatch(/whole city/);
  });

  it('1.6.1 with the whole city, a tube house costs the floor cost', () => {
    const state = own({ 4: 1, 6: 1, 8: 1 });
    const after = expectOk(applyAction(GAME_DATA, state, build(4)));
    expect(getProperty(after, 4)?.buildLevel).toBe(2);
    expect(getPlayer(after, state.turn.player).cash).toBe(1500 - streetCost(4, 2));
  });

  it('1.6.1 a hotel is the top level: nothing is built on it', () => {
    const state = own({ 4: 4, 6: 4, 8: 4 });
    expect(errorOf(applyAction(GAME_DATA, state, build(4)))).toMatch(/hotel/);
  });

  it('1.6.1 a build needs the cash for it', () => {
    const state = withPlayer(own({ 1: 0 }), newGame(2).turn.player, { cash: 1 });
    expect(errorOf(applyAction(GAME_DATA, state, build(1)))).toMatch(/cash/);
  });

  it('1.6.2 even building: in a wholly owned city the highest and lowest levels differ by at most 1', () => {
    const state = own({ 4: 1, 6: 1, 8: 1 });
    const once = expectOk(applyAction(GAME_DATA, state, build(4)));
    expect(getProperty(once, 4)?.buildLevel).toBe(2);
    expect(errorOf(applyAction(GAME_DATA, once, build(4)))).toMatch(/even/);
  });

  it('1.6.2 even building also holds for stalls in a wholly owned city', () => {
    const state = own({ 4: 1, 6: 0, 8: 0 });
    expect(errorOf(applyAction(GAME_DATA, state, build(4)))).toMatch(/even/);
    const after = expectOk(applyAction(GAME_DATA, state, build(6)));
    expect(getProperty(after, 6)?.buildLevel).toBe(1);
  });

  it('1.6.3 without the whole city, no street of it may go above level 1', () => {
    const state = theirs(own({ 4: 1 }), [6, 8]);
    expect(errorOf(applyAction(GAME_DATA, state, build(4)))).toMatch(/whole city/);
  });

  it('1.6.3 a street in a city you do not wholly own can still take a stall', () => {
    const state = theirs(own({ 4: 0 }), [6, 8]);
    expect(getProperty(expectOk(applyAction(GAME_DATA, state, build(4))), 4)?.buildLevel).toBe(1);
  });

  it('1.6.3 a mortgaged street in the city stops the whole-city rule for floors', () => {
    const state = withProperty(own({ 4: 1, 6: 1, 8: 1 }), 8, { mortgaged: true });
    expect(errorOf(applyAction(GAME_DATA, state, build(4)))).toMatch(/whole city/);
  });
});

describe('1.6.4 selling a level', () => {
  it('1.6.4 selling a level returns half the cost of that level, rounded up', () => {
    const state = own({ 4: 2, 6: 1, 8: 1 });
    const before = getPlayer(state, state.turn.player).cash;
    const after = expectOk(applyAction(GAME_DATA, state, sell(4)));
    expect(getProperty(after, 4)?.buildLevel).toBe(1);
    expect(getPlayer(after, state.turn.player).cash).toBe(before + Math.ceil(streetCost(4, 2) / 2));
  });

  it('1.6.4 selling a stall returns half the stall cost, rounded up', () => {
    const state = own({ 1: 1 });
    const after = expectOk(applyAction(GAME_DATA, state, sell(1)));
    expect(getProperty(after, 1)?.buildLevel).toBe(0);
    expect(getPlayer(after, state.turn.player).cash).toBe(1500 + Math.ceil(streetCost(1, 1) / 2));
  });

  it('1.6.4 a sale must leave the even-building rule satisfied in a wholly owned city', () => {
    const state = own({ 4: 2, 6: 1, 8: 1 });
    expect(errorOf(applyAction(GAME_DATA, state, sell(6)))).toMatch(/even/);
  });

  it('1.6.4 a sale is allowed in a Tết round, when building is not', () => {
    const state = own({ 4: 1 }, 12);
    expect(errorOf(applyAction(GAME_DATA, state, build(4)))).toMatch(/Tết|cannot/);
    expect(getProperty(expectOk(applyAction(GAME_DATA, state, sell(4))), 4)?.buildLevel).toBe(0);
  });

  it('1.6.4 a sale is allowed at the buy step, to raise cash for a purchase', () => {
    const state = withStage(own({ 1: 1 }), { kind: 'buy', space: 4 });
    expect(getProperty(expectOk(applyAction(GAME_DATA, state, sell(1))), 1)?.buildLevel).toBe(0);
  });
});

describe('1.5 item 3: nobody builds in a Tết round', () => {
  it('1.5.3 building is refused in a Tết round, whatever the step', () => {
    const state = own({ 1: 0 }, 24);
    expect(errorOf(applyAction(GAME_DATA, state, build(1)))).toMatch(/Tết/);
  });
});
