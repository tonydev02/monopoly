import { describe, expect, it } from 'vitest';
import { GAME_DATA } from './game-data.ts';
import { validateGameData } from './validate-game-data.ts';

// The validator takes unknown input, as a loaded file would. These tests edit a plain
// copy of the data, so they can break one thing at a time.
type Draft = any;

const draft = (): Draft => structuredClone(GAME_DATA);

/** Asserts the input is rejected and that one of the error messages matches. */
function expectRejected(input: unknown, message: RegExp): void {
  const result = validateGameData(input);
  if (result.ok) throw new Error('expected the data to be rejected');
  expect(result.errors.join('\n')).toMatch(message);
}

describe('validateGameData', () => {
  it('accepts the game data file', () => {
    expect(validateGameData(GAME_DATA).ok).toBe(true);
  });

  it('accepts a copy of the game data file', () => {
    expect(validateGameData(draft()).ok).toBe(true);
  });

  it('rejects input that is not an object', () => {
    expectRejected(null, /must be an object/);
    expectRejected([], /must be an object/);
  });

  describe('wrong space count', () => {
    it('rejects a board with one space too few', () => {
      const data = draft();
      data.spaces.pop();
      expectRejected(data, /36 spaces, found 35/);
    });

    it('rejects a board with one space too many', () => {
      const data = draft();
      data.spaces.push(structuredClone(data.spaces[2]));
      expectRejected(data, /36 spaces, found 37/);
    });
  });

  describe('unknown group', () => {
    it('rejects a street whose group is not one of the eight cities', () => {
      const data = draft();
      data.spaces[1].group = 'atlantis';
      expectRejected(data, /unknown group "atlantis"/);
    });
  });

  describe('missing rent level', () => {
    it('rejects a street with only four rent levels', () => {
      const data = draft();
      data.spaces[1].rent = data.spaces[1].rent.slice(0, 4);
      expectRejected(data, /rent must be a list of 5 whole numbers, found 4 entries/);
    });

    it('rejects a street with no whole-city rent', () => {
      const data = draft();
      delete data.spaces[1].wholeCityRent;
      expectRejected(data, /wholeCityRent must be a whole number of tr/);
    });
  });

  describe('non-integer money', () => {
    it.each([80.5, Number.NaN, -10])('rejects a street price of %s', (price) => {
      const data = draft();
      data.spaces[1].price = price;
      expectRejected(data, /price must be a whole number of tr, 0 or more/);
    });

    it('rejects a fractional starting cash', () => {
      const data = draft();
      data.startingCash = 1500.5;
      expectRejected(data, /startingCash must be a whole number of tr/);
    });

    it('rejects a fractional amount on a card', () => {
      const data = draft();
      data.decks['li-xi'][0].effect.amount = 50.25;
      expectRejected(data, /amount must be a whole number of tr/);
    });
  });

  describe('duplicate names', () => {
    it('rejects two streets with the same name', () => {
      const data = draft();
      data.spaces[16].name = 'Đường Hai Bà Trưng';
      expectRejected(data, /duplicate name "Đường Hai Bà Trưng"/);
    });

    it('rejects a station with the same name as a street', () => {
      const data = draft();
      data.spaces[7].name = 'Đường Bùi Viện';
      expectRejected(data, /duplicate name "Đường Bùi Viện"/);
    });
  });

  describe('cards and decks', () => {
    it('rejects a deck with the wrong number of cards', () => {
      const data = draft();
      data.decks['li-xi'].pop();
      expectRejected(data, /decks\.li-xi must hold 12 cards, found 11/);
    });

    it('rejects a card that moves to a space that is not on the board', () => {
      const data = draft();
      data.decks['chuyen-pho'][0].effect.space = 36;
      expectRejected(data, /must be a space on the board \(0 to 35\)/);
    });

    it('rejects a card effect of an unknown kind', () => {
      const data = draft();
      data.decks['li-xi'][0].effect = { kind: 'teleport', amount: 50 };
      expectRejected(data, /"teleport" is not a known card effect kind/);
    });
  });

  it('rejects a space of an unknown kind', () => {
    const data = draft();
    data.spaces[3].kind = 'jail';
    expectRejected(data, /spaces\[3\]\.kind "jail" is not a known space kind/);
  });
});
