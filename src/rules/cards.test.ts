import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { getPlayer, getProperty, type GameState } from './state.ts';
import { applyAction, playDice } from './turn.ts';
import { errorOf, expectOk, newGame, withDeckTop, withPlayer, withProperty, withStage } from './fixtures.ts';

// Rule 1.10 items 3 and 4 (the two card decks) and rule 1.1 item 4 (reshuffle) of
// monopoly/artifact:game-design.html. Lì Xì is space 5 and 21; Chuyện Phố is space 13 and 30.
// Lì Xì cards: 0 collect 50, 5 Sinh nhật, 9 Tiền điện, 10 Thợ quen (keep), 11 Khách quen (keep).
// Chuyện Phố cards: 0 Xe khách đêm, 1 Lên tàu, 2 Festival Huế, 4 Vé máy bay, 5 Giờ tan tầm, 6 Phạt nguội,
// 7 Sốt đất, 8 Bão đổ bộ, 9 Dẹp vỉa hè, 10 Giải tỏa, 11 Xe ôm quen (keep).

/** Two players; the turn player stands on `position` with `cash`, and the top card of `deck` is `card`. */
function drawing(deck: 'li-xi' | 'chuyen-pho', card: number, position: number, cash = 1500): GameState {
  const state = newGame(2);
  return withDeckTop(withPlayer(state, state.turn.player, { position, cash }), deck, card);
}

const me = (state: GameState) => state.turn.player;
const other = (state: GameState) => state.seats.find((id) => id !== state.turn.player) ?? 1;

describe('1.10.3 the two decks', () => {
  it('1.10.3 the top card is drawn and done at once, then discarded', () => {
    const start = drawing('li-xi', 0, 0);
    const after = expectOk(playDice(GAME_DATA, start, [2, 3]));
    expect(getPlayer(after, me(after)).cash).toBe(1500 + 50);
    expect(after.decks['li-xi'].discard).toEqual([0]);
    expect(after.decks['li-xi'].draw).not.toContain(0);
  });

  it('1.10.3 a card that says Keep is held by the player, not discarded', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('li-xi', 10, 0), [2, 3]));
    expect(getPlayer(after, me(after)).kept).toEqual([{ deck: 'li-xi', index: 10 }]);
    expect(after.decks['li-xi'].discard).not.toContain(10);
  });

  it('1.10.3 a deck with no cards left is reshuffled from its discard pile', () => {
    const start = newGame(2);
    const empty = { ...start, decks: { ...start.decks, 'li-xi': { draw: [], discard: [0, 1, 2] } } };
    const after = expectOk(playDice(GAME_DATA, withPlayer(empty, me(empty), { position: 0 }), [2, 3]));
    const drawn = after.decks['li-xi'].discard;
    expect(drawn).toHaveLength(1);
    expect(after.decks['li-xi'].draw).toHaveLength(2);
    expect([...after.decks['li-xi'].draw, ...drawn].sort()).toEqual([0, 1, 2]);
    expect([50, 150, 120]).toContain(getPlayer(after, me(after)).cash - 1500);
  });
});

describe('1.10.4 card effects', () => {
  it('1.10.4 a card that makes you pay is paid at once when you can', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 6, 10, 100), [1, 2]));
    expect(getPlayer(after, me(after)).cash).toBe(100 - 60);
  });

  it('1.10.4 a card that makes you pay follows rule 1.11 if you cannot: here you go out', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 6, 10, 10), [1, 2]));
    expect(getPlayer(after, me(after)).out).toBe(true);
  });

  it('1.10.4 Sinh nhật: every other player pays you 20', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('li-xi', 5, 0), [2, 3]));
    expect(getPlayer(after, me(after)).cash).toBe(1500 + 20);
    expect(getPlayer(after, other(after)).cash).toBe(1500 - 20);
  });

  it('1.10.4 Tiền điện mùa nóng: 10 tr per build level you own, at most 200', () => {
    let state = drawing('li-xi', 9, 0);
    state = withProperty(state, 1, { owner: me(state), buildLevel: 2 });
    state = withProperty(state, 4, { owner: me(state), buildLevel: 1 });
    const after = expectOk(playDice(GAME_DATA, state, [2, 3]));
    expect(getPlayer(after, me(after)).cash).toBe(1500 - 30);
  });

  it('1.10.4 Sốt đất: 20 tr for each property you own, mortgaged or not', () => {
    let state = drawing('chuyen-pho', 7, 10);
    state = withProperty(state, 1, { owner: me(state) });
    state = withProperty(state, 7, { owner: me(state), mortgaged: true });
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, me(after)).cash).toBe(1500 + 40);
  });

  it('1.10.4 Bão đổ bộ: every player pays 30 per build level on Hội An, Đà Nẵng and Huế streets', () => {
    let state = drawing('chuyen-pho', 8, 10);
    state = withProperty(state, 19, { owner: other(state), buildLevel: 2 });
    state = withProperty(state, 1, { owner: me(state), buildLevel: 3 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, other(after)).cash).toBe(1500 - 60);
    expect(getPlayer(after, me(after)).cash).toBe(1500);
  });

  it('1.10.4 Dẹp vỉa hè: every player pays 30 for each street they have at level 1', () => {
    let state = drawing('chuyen-pho', 9, 10);
    state = withProperty(state, 1, { owner: me(state), buildLevel: 1 });
    state = withProperty(state, 2, { owner: me(state), buildLevel: 1 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(getPlayer(after, me(after)).cash).toBe(1500 - 60);
  });

  it('1.10.4 a card that moves you goes forward (clockwise) only; Festival Huế passes no Khởi Hành', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 2, 10), [1, 2]));
    expect(getPlayer(after, me(after)).position).toBe(29);
    expect(getPlayer(after, me(after)).cash).toBe(1500);
  });

  it('1.10.4 Xe khách đêm moves to Khởi Hành and collects the salary once', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 0, 27), [1, 2]));
    expect(getPlayer(after, me(after)).position).toBe(0);
    expect(getPlayer(after, me(after)).cash).toBe(1500 + 150);
  });

  it('1.10.4 Giờ tan tầm moves you to Kẹt Xe without salary, and the jam takes effect', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 5, 10), [1, 2]));
    expect(getPlayer(after, me(after)).position).toBe(9);
    expect(getPlayer(after, me(after)).cash).toBe(1500);
    expect(getPlayer(after, me(after)).road).toBe('jam');
  });

  it('1.10.4 Lên tàu Thống Nhất moves you to the next station and resolves it (here: a purchase)', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 1, 10), [1, 2]));
    expect(getPlayer(after, me(after)).position).toBe(15);
    expect(after.turn.stage).toEqual({ kind: 'buy', space: 15 });
  });

  it('1.10.4 Vé máy bay lets you choose any space, collecting salary if you pass Khởi Hành', () => {
    const chosen = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 4, 10), [1, 2]));
    expect(chosen.turn.stage).toEqual({ kind: 'choose', collectSalary: true });
    expect(errorOf(applyAction(GAME_DATA, chosen, { type: 'chooseSpace', space: 13 }))).toMatch(/choose|same/);
    const moved = expectOk(applyAction(GAME_DATA, chosen, { type: 'chooseSpace', space: 2 }));
    expect(getPlayer(moved, me(moved)).position).toBe(2);
    expect(getPlayer(moved, me(moved)).cash).toBe(1500 + 150);
    expect(moved.turn.stage).toEqual({ kind: 'buy', space: 2 });
  });

  it('1.10.4 Giải tỏa mặt bằng makes you sell one level, when you have one to sell', () => {
    let state = drawing('chuyen-pho', 10, 10);
    state = withProperty(state, 1, { owner: me(state), buildLevel: 1 });
    const chosen = expectOk(playDice(GAME_DATA, state, [1, 2]));
    expect(chosen.turn.stage).toEqual({ kind: 'sellLevel' });
    const sold = expectOk(applyAction(GAME_DATA, chosen, { type: 'sell', space: 1 }));
    expect(getProperty(sold, 1)?.buildLevel).toBe(0);
    expect(getPlayer(sold, me(sold)).cash).toBe(1500 + 10);
    expect(sold.turn.stage).toEqual({ kind: 'after' });
  });

  it('1.10.4 Giải tỏa mặt bằng does nothing when you have no buildings', () => {
    const after = expectOk(playDice(GAME_DATA, drawing('chuyen-pho', 10, 10), [1, 2]));
    expect(after.turn.stage).toEqual({ kind: 'after' });
  });
});

describe('1.10 kept cards', () => {
  it('1.10.3 Thợ quen: your next single build level costs half, and the card is then discarded', () => {
    let state = newGame(2);
    state = withProperty(state, 1, { owner: me(state) });
    state = withPlayer(state, me(state), { kept: [{ deck: 'li-xi', index: 10 }] });
    const built = expectOk(applyAction(GAME_DATA, state, { type: 'build', space: 1 }));
    expect(getPlayer(built, me(built)).cash).toBe(1500 - Math.ceil(20 / 2));
    expect(getPlayer(built, me(built)).kept).toEqual([]);
    expect(built.decks['li-xi'].discard).toContain(10);
  });

  it('1.10.3 Khách quen cancels one rent owed while in debt', () => {
    let state = newGame(2);
    const visitor = me(state);
    state = withProperty(state, 4, { owner: other(state) });
    state = withPlayer(state, visitor, { position: 0, cash: 10, kept: [{ deck: 'li-xi', index: 11 }] });
    const indebt = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(getPlayer(indebt, visitor).out).toBe(false);
    expect(indebt.charges).toHaveLength(1);
    const cancelled = expectOk(applyAction(GAME_DATA, indebt, { type: 'useRentCard' }));
    expect(cancelled.charges).toEqual([]);
    expect(getPlayer(cancelled, visitor).kept).toEqual([]);
    expect(getPlayer(cancelled, visitor).cash).toBe(10);
  });

  it('1.10.4 Xe ôm quen cancels a Kẹt Xe effect without paying', () => {
    let state = newGame(2);
    state = withPlayer(state, me(state), { road: 'jam', kept: [{ deck: 'chuyen-pho', index: 11 }] });
    state = withStage(state, { kind: 'road' });
    const after = expectOk(applyAction(GAME_DATA, state, { type: 'road', choice: 'use-card' }));
    expect(after.turn.stage).toEqual({ kind: 'roll', dice: 2 });
    expect(getPlayer(after, me(after)).cash).toBe(1500);
    expect(getPlayer(after, me(after)).kept).toEqual([]);
    expect(after.decks['chuyen-pho'].discard).toContain(11);
  });
});
