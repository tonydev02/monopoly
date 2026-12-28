import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, getProperty, type GameState, type Trade } from './state.ts';
import { applyAction } from './turn.ts';
import { errorOf, expectOk, newGame, withCharge, withPlayer, withProperty, withStage } from './fixtures.ts';

// Rule 1.8 items 1 to 3 (trading) and rule 1.11 item 1 (no trading in debt) of monopoly/artifact:game-design.html.
// Space indices: Cần Thơ street 1; Sài Gòn streets 4, 6, 8; station 7; mortgaged cases use station 7.

/** The turn player (`me`) and the other player; the listed spaces are owned as given (owner: 'me' or 'them'). */
function scene(owned: Record<number, { owner: 'me' | 'them'; level?: number; mortgaged?: boolean }>): {
  state: GameState;
  me: number;
  them: number;
} {
  let state = newGame(2);
  const me = state.turn.player;
  const them = state.seats.find((id) => id !== me) ?? 1;
  for (const [space, patch] of Object.entries(owned)) {
    state = withProperty(state, Number(space), {
      owner: patch.owner === 'me' ? me : them,
      buildLevel: patch.level ?? 0,
      mortgaged: patch.mortgaged ?? false,
    });
  }
  return { state, me, them };
}

const offer = (spaces: number[] = [], cash = 0) => ({ spaces, cash });
const propose = (trade: Trade) => ({ type: 'propose' as const, trade });
const answer = (accept: boolean) => ({ type: 'answerTrade' as const, accept });

describe('1.8 trading', () => {
  it('1.8.1 an accepted proposal moves the properties and the cash, both ways', () => {
    const { state, me, them } = scene({ 1: { owner: 'me' } });
    const offered = expectOk(applyAction(GAME_DATA, state, propose({ to: them, give: offer([1]), get: offer([], 100) })));
    const done = expectOk(applyAction(GAME_DATA, offered, answer(true)));
    expect(getProperty(done, 1)?.owner).toBe(them);
    expect(getPlayer(done, me).cash).toBe(1500 + 100);
    expect(getPlayer(done, them).cash).toBe(1500 - 100);
    expect(done.turn.stage).toEqual({ kind: 'roll', dice: 2 });
  });

  it('1.8.1 a refused proposal changes nothing and returns to the same business step', () => {
    const { state, me, them } = scene({ 1: { owner: 'me' } });
    const offered = expectOk(applyAction(GAME_DATA, state, propose({ to: them, give: offer([1]), get: offer([], 100) })));
    const refused = expectOk(applyAction(GAME_DATA, offered, answer(false)));
    expect(getProperty(refused, 1)?.owner).toBe(me);
    expect(getPlayer(refused, me).cash).toBe(1500);
    expect(refused.turn.stage).toEqual({ kind: 'roll', dice: 2 });
  });

  it('1.8.1 a proposal is made only in business steps', () => {
    const { state, them } = scene({ 1: { owner: 'me' } });
    const atBuy = withStage(state, { kind: 'buy', space: 4 });
    expect(errorOf(applyAction(GAME_DATA, atBuy, propose({ to: them, give: offer([1]), get: offer() })))).toMatch(/business/);
  });

  it('1.8.1 at most three trade proposals per turn', () => {
    const { state, them } = scene({ 1: { owner: 'me' } });
    let current = state;
    for (let count = 0; count < GAME_DATA.tradeProposalsPerTurn; count++) {
      current = expectOk(applyAction(GAME_DATA, current, propose({ to: them, give: offer([1]), get: offer([], 1) })));
      current = expectOk(applyAction(GAME_DATA, current, answer(false)));
    }
    expect(errorOf(applyAction(GAME_DATA, current, propose({ to: them, give: offer([1]), get: offer() })))).toMatch(/per turn/);
  });

  it('1.8.1 a proposal goes to another player, and a trade needs cash the other side has', () => {
    const { state, me, them } = scene({ 1: { owner: 'me' } });
    expect(errorOf(applyAction(GAME_DATA, state, propose({ to: me, give: offer([1]), get: offer() })))).toMatch(/another player/);
    expect(errorOf(applyAction(GAME_DATA, state, propose({ to: them, give: offer([1]), get: offer([], 5000) })))).toMatch(/cash/);
  });

  it('1.8.1 a proposal may mix properties and cash in both directions', () => {
    const { state, me, them } = scene({ 1: { owner: 'me' }, 4: { owner: 'them' } });
    const offered = expectOk(applyAction(GAME_DATA, state, propose({ to: them, give: offer([1], 30), get: offer([4], 0) })));
    const done = expectOk(applyAction(GAME_DATA, offered, answer(true)));
    expect(getProperty(done, 1)?.owner).toBe(them);
    expect(getProperty(done, 4)?.owner).toBe(me);
    expect(getPlayer(done, me).cash).toBe(1500 - 30);
    expect(getPlayer(done, them).cash).toBe(1500 + 30);
  });

  it('1.8.2 a street changes hands only if no street of its city is above level 1', () => {
    const { state, them } = scene({ 4: { owner: 'me', level: 2 }, 6: { owner: 'me', level: 1 }, 8: { owner: 'me', level: 1 } });
    expect(errorOf(applyAction(GAME_DATA, state, propose({ to: them, give: offer([6]), get: offer() })))).toMatch(/level 1/);
  });

  it('1.8.2 a stall goes with its street', () => {
    const { state, them } = scene({ 1: { owner: 'me', level: 1 } });
    const offered = expectOk(applyAction(GAME_DATA, state, propose({ to: them, give: offer([1]), get: offer() })));
    const done = expectOk(applyAction(GAME_DATA, offered, answer(true)));
    expect(getProperty(done, 1)).toMatchObject({ owner: them, buildLevel: 1 });
  });

  it('1.8.2 a mortgaged property stays mortgaged, with no fee', () => {
    const { state, me, them } = scene({ 7: { owner: 'me', mortgaged: true } });
    const offered = expectOk(applyAction(GAME_DATA, state, propose({ to: them, give: offer([7]), get: offer([], 50) })));
    const done = expectOk(applyAction(GAME_DATA, offered, answer(true)));
    expect(getProperty(done, 7)).toMatchObject({ owner: them, mortgaged: true });
    expect(getPlayer(done, me).cash).toBe(1500 + 50);
  });

  it('1.8.3 kept cards are not part of a trade: they stay with their holder', () => {
    const { state: start, me, them } = scene({ 1: { owner: 'me' } });
    const state = withPlayer(start, me, { kept: [{ deck: 'li-xi', index: 10 }] });
    const offered = expectOk(applyAction(GAME_DATA, state, propose({ to: them, give: offer([1]), get: offer() })));
    const done = expectOk(applyAction(GAME_DATA, offered, answer(true)));
    expect(getPlayer(done, me).kept).toEqual([{ deck: 'li-xi', index: 10 }]);
    expect(getPlayer(done, them).kept).toEqual([]);
  });

  it('1.11.1 no trading while in debt', () => {
    const { state, me, them } = scene({ 1: { owner: 'me' }, 7: { owner: 'me' } });
    const owing = withCharge(state, { from: me, to: 'bank', amount: 50, kind: 'other' });
    expect(errorOf(applyAction(GAME_DATA, owing, propose({ to: them, give: offer([1]), get: offer() })))).toMatch(/debt/);
  });
});
