import { afterEach, describe, expect, it } from 'vitest';
import { applyAction, createGame, rentDue, type GameState } from '../rules/index.ts';
import { GAME_DATA } from '../rules/game-data.ts';
import { chooseBotAction } from '../sim/index.ts';
import { cashChanges, drawnCard, feedLines, lineText, seatOf, type FeedLine } from './feed.ts';
import { setLocale } from './i18n.ts';

const name = (seat: number) => `Seat ${seat + 1}`;
const streetIndex = GAME_DATA.spaces.findIndex((space) => space.kind === 'street');
const streetName = GAME_DATA.spaces[streetIndex]?.name ?? '';

afterEach(() => setLocale('vi'));

describe('the words of a feed line', () => {
  it('writes a roll with its landing, in Vietnamese', () => {
    const line: FeedLine = { kind: 'roll', seat: 1, dice: [4, 3], space: streetIndex };
    expect(lineText(GAME_DATA, line, name)).toBe(`Seat 2 gieo 4 + 3, đến ${streetName}`);
  });

  it('writes the same roll in English', () => {
    setLocale('en');
    const line: FeedLine = { kind: 'roll', seat: 1, dice: [4, 3], space: streetIndex };
    expect(lineText(GAME_DATA, line, name)).toBe(`Seat 2 rolls 4 + 3, lands on ${streetName}`);
  });

  it('writes a purchase with its price in triệu đồng', () => {
    const line: FeedLine = { kind: 'buy', seat: 0, space: streetIndex, price: 120 };
    expect(lineText(GAME_DATA, line, name)).toBe(`Seat 1 mua ${streetName} (120 tr)`);
    setLocale('en');
    expect(lineText(GAME_DATA, line, name)).toBe(`Seat 1 buys ${streetName} (120 tr)`);
  });

  it('writes rent to the owner, and rent to a player with no space named', () => {
    const withSpace: FeedLine = { kind: 'rent', from: 1, to: 0, amount: 85, space: streetIndex };
    expect(lineText(GAME_DATA, withSpace, name)).toBe(`Seat 2 trả 85 tr tiền thuê ${streetName} cho Seat 1`);
    const anywhere: FeedLine = { kind: 'rent', from: 1, to: 0, amount: 85, space: null };
    expect(lineText(GAME_DATA, anywhere, name)).toBe('Seat 2 trả 85 tr tiền thuê cho Seat 1');
  });

  it('writes a payment to the bank at a fee, and without a space', () => {
    expect(lineText(GAME_DATA, { kind: 'pay', from: 2, amount: 40, space: null }, name)).toBe('Seat 3 nộp 40 tr cho ngân hàng');
    expect(lineText(GAME_DATA, { kind: 'pay', from: 2, amount: 40, space: streetIndex }, name)).toBe(`Seat 3 nộp 40 tr tại ${streetName}`);
  });

  it('writes an auction result and a unsold auction', () => {
    expect(lineText(GAME_DATA, { kind: 'auctionWon', seat: 3, space: streetIndex, amount: 90 }, name)).toBe(
      `Seat 4 thắng đấu giá ${streetName} với 90 tr`,
    );
    expect(lineText(GAME_DATA, { kind: 'auctionUnsold', space: streetIndex }, name)).toBe(`Không ai mua ${streetName} trong đấu giá`);
  });

  it('writes a Tết round with the bonus every player gets', () => {
    const line: FeedLine = { kind: 'tet', round: 12, bonus: GAME_DATA.tetBonus, seats: [0, 1] };
    expect(lineText(GAME_DATA, line, name)).toBe(`Tết vòng 12: mỗi người nhận ${GAME_DATA.tetBonus} tr`);
  });

  it('writes a card with its effect, and a kept card being used', () => {
    const card = GAME_DATA.decks['li-xi'][0];
    if (!card) throw new Error('the first deck has no card');
    const drawn = lineText(GAME_DATA, { kind: 'card', seat: 0, deck: 'li-xi', card }, name);
    expect(drawn.startsWith(`Seat 1 rút thẻ "${card.name}": `)).toBe(true);
    expect(lineText(GAME_DATA, { kind: 'kept', seat: 0, card }, name)).toBe(`Seat 1 dùng thẻ giữ "${card.name}"`);
  });

  it('writes the end of the game for the two ways it can end', () => {
    expect(lineText(GAME_DATA, { kind: 'end', winner: 2, reason: 'last-standing' }, name)).toBe(
      'Seat 3 là người cuối cùng còn lại và thắng ván',
    );
    setLocale('en');
    expect(lineText(GAME_DATA, { kind: 'end', winner: 2, reason: 'round-cap' }, name)).toBe(
      'The last round is over: Seat 3 has the highest net worth and wins',
    );
  });

  it('gives every line a sentence in both languages (no key left unfilled)', () => {
    const sample: FeedLine[] = [
      { kind: 'salary', seat: 0, amount: 150 },
      { kind: 'arrive', seat: 0, space: 1 },
      { kind: 'ride', seat: 0, space: 1 },
      { kind: 'road', seat: 0, space: 1, trouble: 'jam' },
      { kind: 'road', seat: 0, space: 1, trouble: 'pass' },
      { kind: 'decline', seat: 0, space: 1 },
      { kind: 'auctionStart', space: 1 },
      { kind: 'bid', seat: 0, space: 1, amount: 50 },
      { kind: 'pass', seat: 0, space: 1 },
      { kind: 'build', seat: 0, space: 1, level: 1, cost: 20 },
      { kind: 'sell', seat: 0, space: 1, level: 0, refund: 10 },
      { kind: 'mortgage', seat: 0, space: 1, amount: 40 },
      { kind: 'redeem', seat: 0, space: 1, amount: 44 },
      { kind: 'propose', from: 0, to: 1 },
      { kind: 'trade', from: 0, to: 1, accepted: true, cash: 0 },
      { kind: 'trade', from: 0, to: 1, accepted: true, cash: 30 },
      { kind: 'trade', from: 0, to: 1, accepted: false, cash: 0 },
      { kind: 'collect', to: 0, amount: 10 },
      { kind: 'round', round: 3 },
      { kind: 'out', seat: 0 },
    ];
    for (const language of ['vi', 'en'] as const) {
      setLocale(language);
      for (const line of sample) {
        const text = lineText(GAME_DATA, line, name);
        expect(text, `${language} ${line.kind}`).not.toMatch(/\{\w+\}/);
        expect(text.length, `${language} ${line.kind}`).toBeGreaterThan(0);
      }
    }
  });

  it('marks a line with the seat it is about, and none when no seat is', () => {
    expect(seatOf({ kind: 'rent', from: 2, to: 0, amount: 5, space: null })).toBe(2);
    expect(seatOf({ kind: 'auctionStart', space: 1 })).toBeNull();
  });
});

describe('the cash a line moves', () => {
  it('moves money from the payer to the receiver, and salary in', () => {
    expect(cashChanges({ kind: 'rent', from: 1, to: 0, amount: 85, space: null })).toEqual([
      { seat: 1, amount: -85 },
      { seat: 0, amount: 85 },
    ]);
    expect(cashChanges({ kind: 'salary', seat: 2, amount: 150 })).toEqual([{ seat: 2, amount: 150 }]);
    expect(cashChanges({ kind: 'propose', from: 0, to: 1 })).toEqual([]);
  });
});

/** Every action of a bot game, with the state before and after it, from the first roll to the end. */
function botSteps(seed: number, players: number, limit = 4000) {
  const steps: { before: GameState; after: GameState; action: ReturnType<typeof chooseBotAction> }[] = [];
  let state = createGame(GAME_DATA, { seed, playerCount: players });
  for (let i = 0; i < limit && !state.result; i++) {
    const action = chooseBotAction(GAME_DATA, state);
    const outcome = applyAction(GAME_DATA, state, action);
    if (!outcome.ok) throw new Error(`the bot's action was refused: ${outcome.error}`);
    steps.push({ before: state, after: outcome.state, action });
    state = outcome.state;
  }
  return steps;
}

describe('the feed of bot games', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

  it('accounts for every change of cash in a step that no card made', () => {
    for (const seed of SEEDS) {
      for (const { before, after, action } of botSteps(seed, 4)) {
        if (drawnCard(GAME_DATA, before, after)) continue;
        const lines = feedLines(GAME_DATA, before, after, action);
        const moved = new Map<number, number>();
        for (const line of lines) for (const change of cashChanges(line)) moved.set(change.seat, (moved.get(change.seat) ?? 0) + change.amount);
        after.players.forEach((player) => {
          const change = player.cash - (before.players[player.id]?.cash ?? player.cash);
          expect(moved.get(player.id) ?? 0, `seed ${seed} ${action.type} seat ${player.id}`).toBe(change);
        });
      }
    }
  });

  it('writes rent at the rent the rules charge, when the payer pays it without debt', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      for (const { before, after, action } of botSteps(seed, 4)) {
        if (drawnCard(GAME_DATA, before, after)) continue;
        for (const line of feedLines(GAME_DATA, before, after, action)) {
          if (line.kind !== 'rent' || line.space === null) continue;
          // A payer who ends in debt paid what they had; the rent they could not pay is owed later.
          if (after.charges.some((charge) => charge.from === line.from) || after.players[line.from]?.out) continue;
          const due = rentDue(GAME_DATA, before, line.from, line.space);
          expect(line.amount, `seed ${seed} rent on space ${line.space}`).toBe(due);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('uses every kind of line the rules can produce in some game', () => {
    const seen = new Set<FeedLine['kind']>();
    for (const seed of [...SEEDS, 9, 10, 11, 12, 13, 14, 15, 16]) {
      for (const { before, after, action } of botSteps(seed, 4)) {
        for (const line of feedLines(GAME_DATA, before, after, action)) seen.add(line.kind);
      }
    }
    for (const kind of ['roll', 'buy', 'rent', 'salary', 'round', 'tet', 'end', 'card', 'pay', 'decline', 'auctionStart']) {
      expect(seen.has(kind as FeedLine['kind']), kind).toBe(true);
    }
  });
});
