import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, getProperty } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import { expectOk, newGame, withDeckTop, withPlayer, withProperty } from './fixtures.ts';

// Rule 1.2 (a turn) of monopoly/artifact:game-design.html: business steps 2 and 6, and resolving the space landed on.

describe('1.2 a turn', () => {
  it('1.2.2 before the first roll, the player may mortgage, redeem and build', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withProperty(state, 7, { owner: me, mortgaged: true });
    state = withProperty(state, 1, { owner: me });
    const redeemed = expectOk(applyAction(GAME_DATA, state, { type: 'redeem', space: 7 }));
    expect(getProperty(redeemed, 7)?.mortgaged).toBe(false);
    const built = expectOk(applyAction(GAME_DATA, redeemed, { type: 'build', space: 1 }));
    expect(getProperty(built, 1)?.buildLevel).toBe(1);
    const mortgaged = expectOk(applyAction(GAME_DATA, built, { type: 'mortgage', space: 7 }));
    expect(getProperty(mortgaged, 7)?.mortgaged).toBe(true);
    expect(mortgaged.turn.stage).toEqual({ kind: 'roll', dice: 2 });
  });

  it('1.2.4 a card that moves the player makes them resolve the space they reach', () => {
    // Festival Huế (card 2 of Chuyện Phố) moves to Đường Lê Lợi (space 29), a street nobody owns.
    let state = newGame(2);
    state = withPlayer(state, state.turn.player, { position: 10, cash: 1500 });
    state = withDeckTop(state, 'chuyen-pho', 2);
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, after.turn.player).position).toBe(29);
    expect(after.turn.stage).toEqual({ kind: 'buy', space: 29 });
  });
});
