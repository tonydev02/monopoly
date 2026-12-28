import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { rentDue } from './rent.ts';
import { getPlayer } from './state.ts';
import { playDice } from './turn.ts';
import {
  expectOk,
  newGame,
  withPlayer,
  withProperty,
  withRound,
} from './fixtures.ts';

// Rule 1.4 (rent) of monopoly/artifact:game-design.html.
// Space indices: 4 Bùi Viện (Sài Gòn street, rent 25 at level 0, whole-city 55),
// 6 Nguyễn Huệ and 8 Đồng Khởi (Sài Gòn), 7/15/24/31 stations, 11 and 33 markets.

/** Two players; `owner` holds the listed spaces. The visitor is the turn player. */
function scene(owned: Record<number, number>, round = 11) {
  let state = newGame(2);
  const [a, b] = state.seats as [number, number];
  for (const [space, owner] of Object.entries(owned)) {
    state = withProperty(state, Number(space), { owner: owner === 0 ? a : b });
  }
  return { state: withRound(state, round), visitor: a, owner: b };
}

describe('1.4 rent', () => {
  it('1.4.1 landing on another player’s property pays the owner automatically', () => {
    const { state: start, visitor, owner } = scene({ 4: 1 });
    const state = withPlayer(start, visitor, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(getPlayer(after, visitor).cash).toBe(1500 - 75);
    expect(getPlayer(after, owner).cash).toBe(1500 + 75);
  });

  it('1.4.1 a mortgaged property charges no rent', () => {
    const { state: start, visitor, owner } = scene({ 4: 1 });
    const state = withPlayer(withProperty(start, 4, { mortgaged: true }), visitor, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(getPlayer(after, visitor).cash).toBe(1500);
    expect(getPlayer(after, owner).cash).toBe(1500);
  });

  it('1.4.1 an owner landing on their own property pays nothing', () => {
    const { state: start, visitor } = scene({ 4: 0 });
    const state = withPlayer(start, visitor, { position: 0 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(getPlayer(after, visitor).cash).toBe(1500);
  });

  it('1.4.2 a street charges the rent in its row for its build level', () => {
    const { state, visitor, owner } = scene({ 4: 1 });
    const rents = [0, 1, 2, 3, 4].map((level) =>
      rentDue(GAME_DATA, withProperty(state, 4, { buildLevel: level }), visitor, 4),
    );
    expect(rents).toEqual([75, 254, 761, 1523, 2329]);
    expect(owner).toBe(state.seats[1]);
  });

  it('1.4.2 an empty lot charges the whole-city rent when the owner holds every street of the city, none mortgaged', () => {
    const { state, visitor } = scene({ 4: 1, 6: 1, 8: 1 });
    expect(rentDue(GAME_DATA, state, visitor, 4)).toBe(164);
  });

  it('1.4.2 the whole-city rent does not apply once any street of the city is mortgaged', () => {
    const { state, visitor } = scene({ 4: 1, 6: 1, 8: 1 });
    const mortgaged = withProperty(state, 8, { mortgaged: true });
    expect(rentDue(GAME_DATA, mortgaged, visitor, 4)).toBe(75);
  });

  it('1.4.3 station rent depends on how many unmortgaged stations the owner holds', () => {
    const owned = [7, 15, 24, 31];
    const rents = [1, 2, 3, 4].map((count) => {
      const { state, visitor } = scene(Object.fromEntries(owned.slice(0, count).map((s) => [s, 1])));
      return rentDue(GAME_DATA, state, visitor, 7);
    });
    expect(rents).toEqual([41, 96, 164, 274]);
  });

  it('1.4.3 a mortgaged station does not count toward the owner’s station rent', () => {
    const { state, visitor } = scene({ 7: 1, 15: 1, 24: 1, 31: 1 });
    const mortgaged = withProperty(state, 15, { mortgaged: true });
    expect(rentDue(GAME_DATA, mortgaged, visitor, 7)).toBe(164);
  });

  it('1.4.4 with one market, the rent is 5% of the visitor’s cash, between 20 and 150 tr', () => {
    const { state, visitor } = scene({ 11: 1 });
    const at = (cash: number) => rentDue(GAME_DATA, withPlayer(state, visitor, { cash }), visitor, 11);
    expect(at(1000)).toBe(50);
    expect(at(100)).toBe(20);
    expect(at(5000)).toBe(150);
  });

  it('1.4.4 with both markets, the rent is 10% of the visitor’s cash, between 40 and 300 tr', () => {
    const { state, visitor } = scene({ 11: 1, 33: 1 });
    const at = (cash: number) => rentDue(GAME_DATA, withPlayer(state, visitor, { cash }), visitor, 11);
    expect(at(1005)).toBe(101);
    expect(at(100)).toBe(40);
    expect(at(9000)).toBe(300);
  });

  it('1.4.4 market rent counts the visitor’s cash after the salary of a pass through Khởi Hành', () => {
    const { state: start, visitor } = scene({ 11: 1 });
    const state = withPlayer(start, visitor, { position: 35, cash: 300 });
    const after = expectOk(playDice(GAME_DATA, state, [6, 6]));
    // 300 + 150 salary = 450; 5% of 450 is 22.5, rounded up to 23.
    expect(getPlayer(after, visitor).cash).toBe(450 - 23);
  });

  it('1.4.5 in a Tết round, street rent is multiplied by 1.5, rounded up', () => {
    const { state, visitor } = scene({ 4: 1 }, 12);
    expect(rentDue(GAME_DATA, state, visitor, 4)).toBe(113);
  });

  it('1.4.5 in a Tết round, station rent is multiplied by 1.5', () => {
    const { state, visitor } = scene({ 7: 1 }, 12);
    expect(rentDue(GAME_DATA, state, visitor, 7)).toBe(Math.ceil(41 * 1.5));
  });

  it('1.4.5 in a Tết round, market rent is not multiplied', () => {
    const { state, visitor } = scene({ 11: 1 }, 12);
    const rich = withPlayer(state, visitor, { cash: 1000 });
    expect(rentDue(GAME_DATA, rich, visitor, 11)).toBe(50);
  });

  it('1.4.5 outside Tết rounds, street rent is not multiplied', () => {
    const { state, visitor } = scene({ 4: 1 }, 11);
    expect(rentDue(GAME_DATA, state, visitor, 4)).toBe(75);
  });

  it('1.4.6 a visitor who cannot pay the rent, even by selling and mortgaging, goes out (rule 1.11)', () => {
    const { state: start, visitor, owner } = scene({ 4: 1 });
    const state = withPlayer(start, visitor, { position: 0, cash: 10 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(getPlayer(after, visitor).out).toBe(true);
    expect(getPlayer(after, owner).cash).toBe(1500 + 10);
  });

  it('1.4.6 a visitor who owes rent they can cover by mortgaging is in debt until they raise it', () => {
    const { state: start, visitor } = scene({ 4: 1, 7: 0 });
    const state = withPlayer(start, visitor, { position: 0, cash: 10 });
    const after = expectOk(playDice(GAME_DATA, state, [1, 3]));
    expect(after.charges).toHaveLength(1);
    expect(getPlayer(after, visitor).cash).toBe(10);
  });
});
