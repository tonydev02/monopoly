import { describe, expect, it } from 'vitest';
import { GAME_DATA, type DeckId } from './game-data.ts';
import { createGame } from './state.ts';

// Rule 1.1 (setup) of monopoly/artifact:game-design.html, items 1 and 4.

describe('1.1 setup: human or bot, and the card decks', () => {
  it('1.1.1 each player is marked as a human or a bot; humans by default', () => {
    const humans = createGame(GAME_DATA, { seed: 1, playerCount: 3 });
    expect(humans.players.map((p) => p.bot)).toEqual([false, false, false]);

    const mixed = createGame(GAME_DATA, { seed: 1, playerCount: 3, bots: [false, true, true] });
    expect(mixed.players.map((p) => p.bot)).toEqual([false, true, true]);
  });

  it('1.1.1 there is one bot flag per player', () => {
    expect(() => createGame(GAME_DATA, { seed: 1, playerCount: 3, bots: [true] })).toThrow(RangeError);
  });

  it('1.1.4 both card decks are shuffled at setup: each card once, in a seeded order', () => {
    const state = createGame(GAME_DATA, { seed: 7, playerCount: 2 });
    for (const deck of Object.keys(GAME_DATA.decks) as DeckId[]) {
      const pile = state.decks[deck];
      const everyCard = GAME_DATA.decks[deck].map((_, index) => index);
      expect([...pile.draw].sort((a, b) => a - b)).toEqual(everyCard);
      expect(pile.discard).toEqual([]);
    }
    expect(createGame(GAME_DATA, { seed: 7, playerCount: 2 }).decks).toEqual(state.decks);
    expect(createGame(GAME_DATA, { seed: 8, playerCount: 2 }).decks).not.toEqual(state.decks);
  });
});
