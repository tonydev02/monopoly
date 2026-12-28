import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { createGame } from './state.ts';

// Rule 1.1 (setup) of monopoly/artifact:game-design.html.

describe('1.1 setup', () => {
  it('1.1.1 seats two to four players, each on space 0 with 1,500 tr and no road trouble', () => {
    for (const playerCount of [2, 3, 4]) {
      const state = createGame(GAME_DATA, { seed: 3, playerCount });
      expect(state.players).toHaveLength(playerCount);
      for (const player of state.players) {
        expect(player.position).toBe(0);
        expect(player.cash).toBe(1500);
        expect(player.road).toBe('none');
      }
    }
  });

  it('1.1.1 refuses a player count outside two to four', () => {
    expect(() => createGame(GAME_DATA, { seed: 1, playerCount: 1 })).toThrow(RangeError);
    expect(() => createGame(GAME_DATA, { seed: 1, playerCount: 5 })).toThrow(RangeError);
  });

  it('1.1.2 draws the seat order from the seed, the same way each time', () => {
    const first = createGame(GAME_DATA, { seed: 11, playerCount: 4 });
    const second = createGame(GAME_DATA, { seed: 11, playerCount: 4 });
    expect(first.seats).toEqual(second.seats);
    expect([...first.seats].sort()).toEqual([0, 1, 2, 3]);
  });

  it('1.1.2 gives a different seat order for some other seed', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      orders.add(createGame(GAME_DATA, { seed, playerCount: 4 }).seats.join(','));
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it('1.1.3 starts in round 1, and the first seat plays first', () => {
    const state = createGame(GAME_DATA, { seed: 5, playerCount: 3 });
    expect(state.round).toBe(1);
    expect(state.seatIndex).toBe(0);
    expect(state.turn.player).toBe(state.seats[0]);
  });

  it('1.1.5 starts with no property owned', () => {
    const state = createGame(GAME_DATA, { seed: 5, playerCount: 2 });
    const owned = state.properties.filter((p) => p !== null && p.owner !== null);
    expect(owned).toEqual([]);
    const propertySpaces = GAME_DATA.spaces.filter(
      (s) => s.kind === 'street' || s.kind === 'station' || s.kind === 'market',
    );
    expect(state.properties.filter((p) => p !== null)).toHaveLength(propertySpaces.length);
  });
});
