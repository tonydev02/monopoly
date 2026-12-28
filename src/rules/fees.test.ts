import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer } from './state.ts';
import { playDice } from './turn.ts';
import { expectOk, newGame, withPlayer, withProperty } from './fixtures.ts';

// Rule 1.10 items 1 and 2 (fees) of monopoly/artifact:game-design.html.
// Items 3 and 4 are the card decks, which are not in this Issue.
// Space 3 Trạm Thu Phí, space 17 Thuế Nhà Đất.

describe('1.10 fees', () => {
  it('1.10.1 Trạm Thu Phí takes 50 tr to the bank', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, me).position).toBe(3);
    expect(getPlayer(after, me).cash).toBe(1500 - 50);
  });

  it('1.10.2 Thuế Nhà Đất takes 10 tr per property owned plus 10 tr per build level', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 12 });
    state = withProperty(state, 1, { owner: me, buildLevel: 2 });
    state = withProperty(state, 2, { owner: me, buildLevel: 1 });
    const after = expectOk(playDice(GAME_DATA, state, [2, 3]));
    expect(getPlayer(after, me).position).toBe(17);
    // 2 properties at 10 each, plus 3 build levels at 10 each.
    expect(getPlayer(after, me).cash).toBe(1500 - 50);
  });

  it('1.10.2 counts a mortgaged property as owned', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 12 });
    state = withProperty(state, 1, { owner: me, mortgaged: true });
    const after = expectOk(playDice(GAME_DATA, state, [2, 3]));
    expect(getPlayer(after, me).cash).toBe(1500 - 10);
  });

  it('1.10.2 Thuế Nhà Đất is at most 250 tr', () => {
    let state = newGame(2);
    const me = state.turn.player;
    state = withPlayer(state, me, { position: 12 });
    const propertySpaces = GAME_DATA.spaces
      .map((space, index) => ({ space, index }))
      .filter(({ space }) => space.kind === 'street' || space.kind === 'station' || space.kind === 'market');
    for (const { index } of propertySpaces) {
      state = withProperty(state, index, { owner: me, buildLevel: 1 });
    }
    // 26 properties at 10 each and 26 build levels at 10 each would be 520, above the cap.
    const after = expectOk(playDice(GAME_DATA, state, [2, 3]));
    expect(getPlayer(after, me).cash).toBe(1500 - 250);
  });
});
