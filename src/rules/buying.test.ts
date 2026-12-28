import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import { errorOf, expectOk, newGame, withPlayer, withProperty } from './fixtures.ts';

// Rule 1.3 (buying and auctions) of monopoly/artifact:game-design.html.
// Space 4 is Đường Bùi Viện, price 340, so the opening bid is 170 and a raise is 10.

/** Player on space 0 rolls 1 and 3 onto Đường Bùi Viện, which nobody owns. */
function landOnBuiVien(playerCount = 3) {
  let state = newGame(playerCount);
  state = withPlayer(state, state.turn.player, { position: 0 });
  return expectOk(playDice(GAME_DATA, state, [1, 3]));
}

describe('1.3 buying and auctions', () => {
  it('1.3.1 buying takes the price from cash and gives the property to the buyer', () => {
    const state = landOnBuiVien();
    const buyer = state.turn.player;
    expect(state.turn.stage).toEqual({ kind: 'buy', space: 4 });
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'buy' }));
    expect(getPlayer(after, buyer).cash).toBe(1500 - 340);
    expect(after.properties[4]?.owner).toBe(buyer);
  });

  it('1.3.1 refuses to buy with less cash than the price', () => {
    let state = landOnBuiVien();
    state = withPlayer(state, state.turn.player, { cash: 300 });
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'buy' }))).toMatch(/cash/i);
  });

  it('1.3.1 declining starts an auction whose first call is the player after the decliner', () => {
    const state = landOnBuiVien(3);
    const decliner = state.turn.player;
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'decline' }));
    expect(after.turn.stage.kind).toBe('auction');
    if (after.turn.stage.kind !== 'auction') throw new Error('expected auction');
    expect(after.turn.stage.auction.caller).toBe(after.seats[(after.seats.indexOf(decliner) + 1) % 3]);
    expect(after.turn.stage.auction.space).toBe(4);
  });

  it('1.3.2 bidding goes clockwise from the player after the decliner and includes the decliner', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    const [decliner, second, third] = state.seats as [number, number, number];
    expect(state.turn.player).toBe(decliner);
    const callers: number[] = [];
    for (let step = 0; step < 3; step++) {
      if (state.turn.stage.kind !== 'auction') throw new Error('expected auction');
      callers.push(state.turn.stage.auction.caller);
      state = expectOk(applyAction(GAME_DATA, state, { type: 'passBid' }));
    }
    expect(callers).toEqual([second, third, decliner]);
  });

  it('1.3.2 the first bid must be at least half the price', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'bid', amount: 169 }))).toMatch(/bid/i);
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 170 }));
    expect(state.turn.stage.kind).toBe('auction');
  });

  it('1.3.2 each later bid must beat the current bid by at least 10 tr', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 170 }));
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'bid', amount: 179 }))).toMatch(/bid/i);
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 180 }));
    if (state.turn.stage.kind !== 'auction') throw new Error('expected auction');
    expect(state.turn.stage.auction.high).toEqual({
      player: state.seats[2],
      amount: 180,
    });
  });

  it('1.3.2 nobody may bid more than the cash in hand', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    state = withPlayer(state, state.seats[1]!, { cash: 100 });
    expect(errorOf(applyAction(GAME_DATA, state, { type: 'bid', amount: 170 }))).toMatch(/cash/i);
  });

  it('1.3.2 a pass is final: a player who passed is not called again', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    const [, passer, bidder] = state.seats as [number, number, number];
    state = expectOk(applyAction(GAME_DATA, state, { type: 'passBid' })); // passer, after the decliner
    expect(state.turn.stage.kind === 'auction' && state.turn.stage.auction.caller).toBe(bidder);
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 170 })); // bidder
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 180 })); // decliner
    if (state.turn.stage.kind !== 'auction') throw new Error('expected auction');
    expect(state.turn.stage.auction.caller).toBe(bidder);
    expect(state.turn.stage.auction.passed).toEqual([passer]);
  });

  it('1.3.3 ends when all but one have passed and that one has a bid: the bidder pays and takes it', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    const [decliner, bidder, third] = state.seats as [number, number, number];
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 170 })); // bidder
    state = expectOk(applyAction(GAME_DATA, state, { type: 'passBid' })); // third
    state = expectOk(applyAction(GAME_DATA, state, { type: 'passBid' })); // decliner
    expect(state.properties[4]?.owner).toBe(bidder);
    expect(getPlayer(state, bidder).cash).toBe(1500 - 170);
    expect(getPlayer(state, third).cash).toBe(1500);
    expect(getPlayer(state, decliner).cash).toBe(1500);
    expect(state.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.3.3 when nobody bids, the property stays unowned', () => {
    let state = expectOk(applyAction(GAME_DATA, landOnBuiVien(3), { type: 'decline' }));
    for (let step = 0; step < 3; step++) {
      state = expectOk(applyAction(GAME_DATA, state, { type: 'passBid' }));
    }
    expect(state.properties[4]?.owner).toBeNull();
    expect(state.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.3.1 a buyer who cannot afford the listed price can still bid at auction within cash', () => {
    let state = landOnBuiVien(2);
    state = withPlayer(state, state.seats[1]!, { cash: 200 });
    state = expectOk(applyAction(GAME_DATA, state, { type: 'decline' }));
    state = expectOk(applyAction(GAME_DATA, state, { type: 'bid', amount: 170 }));
    state = expectOk(applyAction(GAME_DATA, state, { type: 'passBid' }));
    expect(state.properties[4]?.owner).toBe(state.seats[1]);
  });

  it('1.3.1 an owned property is not offered for purchase again', () => {
    let state = newGame(2);
    state = withProperty(state, 4, { owner: state.seats[1]! });
    state = withPlayer(state, state.turn.player, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(after.turn.stage.kind).not.toBe('buy');
  });
});
