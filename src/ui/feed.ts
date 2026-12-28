// The event feed ("Nhật ký"): what one rules step did, as plain lines. The rules emit no events, so this module reads the
// state before and after the step and the action, and says what changed. Every change of cash is accounted for:
// a line of its own (salary, a purchase, an auction, a build, a mortgage, the Tết bonus, a trade) or a payment between
// players or to the bank, which is what is left over once those lines are taken away. A card draw is one line: the
// card's text says what it moved, so its money is not split into payments.
// The lines are data; their words come from the language files at the time they are drawn (lineText), so a switch of
// language redraws the whole feed.
import { isTetRound } from '../rules/calendar.ts';
import { levelCost, saleValue } from '../rules/build.ts';
import type { Action } from '../rules/turn.ts';
import type { Card, DeckId, GameData, StreetSpace } from '../rules/game-data.ts';
import { getPlayer, type GameState, type PlayerId } from '../rules/state.ts';
import { eventsBetween, forwardPath } from '../demo/events.ts';
import { cardEffectText, levelName, propertyOf } from './describe.ts';
import { money, t, format } from './i18n.ts';
import type { StringKey } from './strings/vi.ts';

export type FeedLine =
  | { readonly kind: 'roll'; readonly seat: PlayerId; readonly dice: readonly number[]; readonly space: number }
  | { readonly kind: 'salary'; readonly seat: PlayerId; readonly amount: number }
  | { readonly kind: 'arrive'; readonly seat: PlayerId; readonly space: number }
  | { readonly kind: 'ride'; readonly seat: PlayerId; readonly space: number }
  | { readonly kind: 'road'; readonly seat: PlayerId; readonly space: number; readonly trouble: 'jam' | 'pass' }
  | { readonly kind: 'card'; readonly seat: PlayerId; readonly deck: DeckId; readonly card: Card }
  | { readonly kind: 'kept'; readonly seat: PlayerId; readonly card: Card }
  | { readonly kind: 'buy'; readonly seat: PlayerId; readonly space: number; readonly price: number }
  | { readonly kind: 'decline'; readonly seat: PlayerId; readonly space: number }
  | { readonly kind: 'auctionStart'; readonly space: number }
  | { readonly kind: 'bid'; readonly seat: PlayerId; readonly space: number; readonly amount: number }
  | { readonly kind: 'pass'; readonly seat: PlayerId; readonly space: number }
  | { readonly kind: 'auctionWon'; readonly seat: PlayerId; readonly space: number; readonly amount: number }
  | { readonly kind: 'auctionUnsold'; readonly space: number }
  | { readonly kind: 'build'; readonly seat: PlayerId; readonly space: number; readonly level: number; readonly cost: number }
  | { readonly kind: 'sell'; readonly seat: PlayerId; readonly space: number; readonly level: number; readonly refund: number }
  | { readonly kind: 'mortgage'; readonly seat: PlayerId; readonly space: number; readonly amount: number }
  | { readonly kind: 'redeem'; readonly seat: PlayerId; readonly space: number; readonly amount: number }
  | { readonly kind: 'propose'; readonly from: PlayerId; readonly to: PlayerId }
  /** `cash` is what `from` pays `to` on top of the properties (negative: `to` pays `from`). */
  | { readonly kind: 'trade'; readonly from: PlayerId; readonly to: PlayerId; readonly accepted: boolean; readonly cash: number }
  | { readonly kind: 'rent'; readonly from: PlayerId; readonly to: PlayerId; readonly amount: number; readonly space: number | null }
  | { readonly kind: 'pay'; readonly from: PlayerId; readonly amount: number; readonly space: number | null }
  | { readonly kind: 'collect'; readonly to: PlayerId; readonly amount: number }
  | { readonly kind: 'round'; readonly round: number }
  | { readonly kind: 'tet'; readonly round: number; readonly bonus: number; readonly seats: readonly PlayerId[] }
  | { readonly kind: 'out'; readonly seat: PlayerId }
  | { readonly kind: 'end'; readonly winner: PlayerId; readonly reason: 'last-standing' | 'round-cap' };

export interface CashChange {
  readonly seat: PlayerId;
  /** Signed: positive when the seat receives money. */
  readonly amount: number;
}

/** The card drawn by the last action, if any. The rules do not report it, so it is read from the decks: a draw takes
 * the top of the draw pile; when the pile was empty, the deck is reshuffled from its discards first. */
export function drawnCard(data: GameData, before: GameState, after: GameState): { deck: DeckId; index: number } | null {
  const player = before.turn.player;
  for (const deck of Object.keys(data.decks) as DeckId[]) {
    const drawBefore = before.decks[deck].draw;
    const drawAfter = after.decks[deck].draw;
    if (drawBefore.length > 0 && drawAfter.length === drawBefore.length - 1) {
      const index = drawBefore[0];
      return index === undefined ? null : { deck, index };
    }
    const discardsBefore = before.decks[deck].discard;
    if (drawBefore.length === 0 && discardsBefore.length > 0 && drawAfter.length === discardsBefore.length - 1) {
      const keptNow = getPlayer(after, player).kept.filter((card) => card.deck === deck);
      const keptBefore = getPlayer(before, player).kept.filter((card) => card.deck === deck);
      const kept = keptNow[keptNow.length - 1];
      if (kept && keptNow.length > keptBefore.length) return { deck, index: kept.index };
      const discarded = after.decks[deck].discard;
      if (discarded.length === 1 && discarded[0] !== undefined) return { deck, index: discarded[0] };
    }
  }
  return null;
}

/** The cash each line moves. Summed per seat, these equal the change of cash that the step made (see the tests). */
export function cashChanges(line: FeedLine): CashChange[] {
  switch (line.kind) {
    case 'salary':
      return [{ seat: line.seat, amount: line.amount }];
    case 'buy':
      return [{ seat: line.seat, amount: -line.price }];
    case 'auctionWon':
      return [{ seat: line.seat, amount: -line.amount }];
    case 'build':
      return [{ seat: line.seat, amount: -line.cost }];
    case 'sell':
      return [{ seat: line.seat, amount: line.refund }];
    case 'mortgage':
      return [{ seat: line.seat, amount: line.amount }];
    case 'redeem':
      return [{ seat: line.seat, amount: -line.amount }];
    case 'trade':
      return line.accepted && line.cash !== 0
        ? [
            { seat: line.from, amount: -line.cash },
            { seat: line.to, amount: line.cash },
          ]
        : [];
    case 'rent':
      return [
        { seat: line.from, amount: -line.amount },
        { seat: line.to, amount: line.amount },
      ];
    case 'pay':
      return [{ seat: line.from, amount: -line.amount }];
    case 'collect':
      return [{ seat: line.to, amount: line.amount }];
    case 'tet':
      return line.seats.map((seat) => ({ seat, amount: line.bonus }));
    default:
      return [];
  }
}

function landingCost(street: StreetSpace, from: number, to: number, discounted: boolean): number {
  let total = 0;
  for (let level = from + 1; level <= to; level++) total += levelCost(street, level);
  if (discounted) total -= levelCost(street, from + 1) - Math.ceil(levelCost(street, from + 1) / 2);
  return total;
}

function refundOf(data: GameData, street: StreetSpace, from: number, to: number): number {
  let total = 0;
  for (let level = from; level > to; level--) total += saleValue(data, street, level);
  return total;
}

function cardKey(card: { deck: DeckId; index: number }): string {
  return `${card.deck}:${card.index}`;
}

/** Cards held before and no longer held after: used, or spent by a rule. Matched one by one, so a repeated card counts. */
function cardsRemoved(before: GameState, after: GameState, seat: PlayerId): { deck: DeckId; index: number }[] {
  const left = new Map<string, number>();
  for (const card of getPlayer(after, seat).kept) left.set(cardKey(card), (left.get(cardKey(card)) ?? 0) + 1);
  const removed: { deck: DeckId; index: number }[] = [];
  for (const card of getPlayer(before, seat).kept) {
    const count = left.get(cardKey(card)) ?? 0;
    if (count > 0) left.set(cardKey(card), count - 1);
    else removed.push({ deck: card.deck, index: card.index });
  }
  return removed;
}

/** The lines one rules step gives, in the order the feed reads them. */
export function feedLines(data: GameData, before: GameState, after: GameState, action: Action): FeedLine[] {
  const lines: FeedLine[] = [];
  const actor = before.turn.player;
  const size = data.spaces.length;
  const events = eventsBetween(data, before, after, action);
  const landedAt = (seat: PlayerId): number => getPlayer(after, seat).position;

  // Dice, the landing, and the salary of a lap (rule 1.2 step 3; a train ride and a chosen flight may pass Khởi Hành too).
  const roll = events.find((event) => event.kind === 'roll');
  if (roll && roll.kind === 'roll') {
    const start = getPlayer(before, roll.seat).position;
    const steps = roll.dice.reduce((sum, die) => sum + die, 0);
    lines.push({ kind: 'roll', seat: roll.seat, dice: roll.dice, space: (start + steps) % size });
    if (start + steps >= size) lines.push({ kind: 'salary', seat: roll.seat, amount: data.salary });
  }
  if (action.type === 'chooseSpace' || action.type === 'ride') {
    const from = getPlayer(before, actor).position;
    const path = forwardPath(size, from, landedAt(actor));
    if (action.type === 'ride') lines.push({ kind: 'ride', seat: actor, space: landedAt(actor) });
    else lines.push({ kind: 'arrive', seat: actor, space: landedAt(actor) });
    const collects = action.type === 'ride' || (before.turn.stage.kind === 'choose' && before.turn.stage.collectSalary);
    if (collects && path.includes(0)) lines.push({ kind: 'salary', seat: actor, amount: data.salary });
  }

  for (const player of after.players) {
    const was = before.players[player.id];
    if (was && was.road === 'none' && player.road !== 'none') {
      lines.push({ kind: 'road', seat: player.id, space: player.position, trouble: player.road });
    }
  }

  const drawn = drawnCard(data, before, after);
  if (drawn) {
    const card = data.decks[drawn.deck][drawn.index];
    if (card) lines.push({ kind: 'card', seat: actor, deck: drawn.deck, card });
  }

  for (const player of before.players) {
    for (const removed of cardsRemoved(before, after, player.id)) {
      const card = data.decks[removed.deck][removed.index];
      if (card) lines.push({ kind: 'kept', seat: player.id, card });
    }
  }

  const stage = before.turn.stage;
  if (action.type === 'buy' && stage.kind === 'buy') {
    lines.push({ kind: 'buy', seat: actor, space: stage.space, price: propertyOf(data, stage.space)?.price ?? 0 });
  }
  if (action.type === 'decline') {
    if (stage.kind === 'buy') lines.push({ kind: 'decline', seat: actor, space: stage.space });
    if (after.turn.stage.kind === 'auction') lines.push({ kind: 'auctionStart', space: after.turn.stage.auction.space });
  }
  if ((action.type === 'bid' || action.type === 'passBid') && stage.kind === 'auction') {
    const { auction } = stage;
    if (action.type === 'bid') lines.push({ kind: 'bid', seat: auction.caller, space: auction.space, amount: action.amount });
    else lines.push({ kind: 'pass', seat: auction.caller, space: auction.space });
    if (after.turn.stage.kind !== 'auction') {
      const high = action.type === 'bid' ? { player: auction.caller, amount: action.amount } : auction.high;
      const owner = after.properties[auction.space]?.owner ?? null;
      if (owner !== null && high && high.player === owner) {
        lines.push({ kind: 'auctionWon', seat: owner, space: auction.space, amount: high.amount });
      } else {
        lines.push({ kind: 'auctionUnsold', space: auction.space });
      }
    }
  }

  for (const event of events) {
    if (event.kind !== 'build') continue;
    const street = data.spaces[event.space];
    const owner = after.properties[event.space]?.owner ?? null;
    const levelBefore = before.properties[event.space]?.buildLevel ?? 0;
    if (owner === null || street?.kind !== 'street') continue;
    if (event.level > levelBefore) {
      const discounted = cardsRemoved(before, after, owner).some((card) => {
        const effect = data.decks[card.deck][card.index]?.effect;
        return effect?.kind === 'keep' && effect.benefit === 'halfNextBuild';
      });
      const cost = landingCost(street, levelBefore, event.level, discounted);
      lines.push({ kind: 'build', seat: owner, space: event.space, level: event.level, cost });
    } else {
      const refund = refundOf(data, street, levelBefore, event.level);
      lines.push({ kind: 'sell', seat: owner, space: event.space, level: event.level, refund });
    }
  }

  before.properties.forEach((property, space) => {
    const next = after.properties[space];
    if (!property || !next || property.mortgaged === next.mortgaged || next.owner === null) return;
    const entry = propertyOf(data, space);
    if (!entry) return;
    if (next.mortgaged) lines.push({ kind: 'mortgage', seat: next.owner, space, amount: entry.mortgage });
    else lines.push({ kind: 'redeem', seat: next.owner, space, amount: entry.redeem });
  });

  if (action.type === 'propose') {
    lines.push({ kind: 'propose', from: actor, to: action.trade.to });
  }
  if (action.type === 'answerTrade' && stage.kind === 'trade') {
    const { trade } = stage;
    const cash = action.accept ? trade.give.cash - trade.get.cash : 0;
    lines.push({ kind: 'trade', from: actor, to: trade.to, accepted: action.accept, cash });
  }

  // Money the steps above account for, so what is left is payments between players or to the bank.
  // A new round may bring the Tết bonus, which is cash too: it is booked before the payments are worked out.
  const round = events.find((event) => event.kind === 'round');
  if (round && round.kind === 'round' && !after.result) {
    if (isTetRound(data, round.round)) {
      const seats = after.players.filter((player) => !player.out).map((player) => player.id);
      lines.push({ kind: 'tet', round: round.round, bonus: data.tetBonus, seats });
    } else {
      lines.push({ kind: 'round', round: round.round });
    }
  }

  // A card's money is its text's; the other steps' money is what the lines above leave over.
  if (!drawn) {
    const booked = new Map<PlayerId, number>();
    for (const line of lines) for (const change of cashChanges(line)) booked.set(change.seat, (booked.get(change.seat) ?? 0) + change.amount);
    const residual = new Map<PlayerId, number>();
    for (const player of after.players) {
      const cashBefore = before.players[player.id]?.cash ?? player.cash;
      const left = player.cash - cashBefore - (booked.get(player.id) ?? 0);
      if (left !== 0) residual.set(player.id, left);
    }
    lines.push(...paymentLines(data, after, residual));
  }

  for (const player of after.players) {
    if (!before.players[player.id]?.out && player.out) lines.push({ kind: 'out', seat: player.id });
  }
  if (!before.result && after.result) lines.push({ kind: 'end', winner: after.result.winner, reason: after.result.reason });
  return lines;
}

/**
 * Pairs the leftover payers with the leftover receivers, in seat order: a payment is a rent when the payer stands on
 * a space the receiver owns, otherwise it is a payment at the payer's space (a fee or a corner) or to the bank.
 * Pairing is by seat order, so with more than one payer and one receiver the split between them is a reading, not a
 * record; the amounts still add up to the cash that moved.
 */
function paymentLines(data: GameData, after: GameState, residual: Map<PlayerId, number>): FeedLine[] {
  const lines: FeedLine[] = [];
  const owing = new Map(residual);
  const payers = [...residual.keys()].filter((seat) => (residual.get(seat) ?? 0) < 0).sort((a, b) => a - b);
  const receiversLeft = (): PlayerId | undefined =>
    [...owing.keys()].sort((a, b) => a - b).find((seat) => (owing.get(seat) ?? 0) > 0);
  for (const payer of payers) {
    let owed = -(residual.get(payer) ?? 0);
    const position = getPlayer(after, payer).position;
    const kind = data.spaces[position]?.kind;
    while (owed > 0) {
      const receiver = receiversLeft();
      if (receiver === undefined) {
        lines.push({ kind: 'pay', from: payer, amount: owed, space: kind === 'fee' || kind === 'corner' ? position : null });
        break;
      }
      const pay = Math.min(owed, owing.get(receiver) ?? 0);
      const owner = after.properties[position]?.owner ?? null;
      lines.push({ kind: 'rent', from: payer, to: receiver, amount: pay, space: owner === receiver ? position : null });
      owed -= pay;
      owing.set(receiver, (owing.get(receiver) ?? 0) - pay);
    }
  }
  for (const seat of [...owing.keys()].sort((a, b) => a - b)) {
    const amount = owing.get(seat) ?? 0;
    if (amount > 0) lines.push({ kind: 'collect', to: seat, amount });
  }
  return lines;
}

/** The seat a line is about, for its colour mark. Null when no seat is.*/
export function seatOf(line: FeedLine): PlayerId | null {
  if ('seat' in line) return line.seat;
  if ('from' in line) return line.from;
  if ('to' in line) return line.to;
  if ('winner' in line) return line.winner;
  return null;
}

function nameOf(data: GameData, space: number | null): string {
  return space === null ? '' : (data.spaces[space]?.name ?? '');
}

/** The sentence for one line, in the current language. `name` gives a seat's label ("Người chơi 1", "Máy 2"). */
export function lineText(data: GameData, line: FeedLine, name: (seat: PlayerId) => string): string {
  const say = (key: StringKey, params: Record<string, string | number>) => format(t(key), params);
  switch (line.kind) {
    case 'roll': {
      const [a = 0, b = 0] = line.dice;
      return say('feedRoll', { name: name(line.seat), a, b, space: nameOf(data, line.space) });
    }
    case 'salary':
      return say('feedSalary', { name: name(line.seat), space: cornerName(data, 'start'), amount: money(line.amount) });
    case 'arrive':
      return say('feedArrive', { name: name(line.seat), space: nameOf(data, line.space) });
    case 'ride':
      return say('feedRide', { name: name(line.seat), space: nameOf(data, line.space) });
    case 'road':
      return say(line.trouble === 'jam' ? 'feedRoadJam' : 'feedRoadPass', { name: name(line.seat), space: nameOf(data, line.space) });
    case 'card':
      return say('feedCard', { name: name(line.seat), card: line.card.name, effect: cardEffectText(data, line.card.effect) });
    case 'kept':
      return say('feedKept', { name: name(line.seat), card: line.card.name });
    case 'buy':
      return say('feedBuy', { name: name(line.seat), space: nameOf(data, line.space), price: money(line.price) });
    case 'decline':
      return say('feedDecline', { name: name(line.seat), space: nameOf(data, line.space) });
    case 'auctionStart':
      return say('feedAuctionStart', { space: nameOf(data, line.space) });
    case 'bid':
      return say('feedBid', { name: name(line.seat), amount: money(line.amount), space: nameOf(data, line.space) });
    case 'pass':
      return say('feedPass', { name: name(line.seat), space: nameOf(data, line.space) });
    case 'auctionWon':
      return say('feedAuctionWon', { name: name(line.seat), space: nameOf(data, line.space), amount: money(line.amount) });
    case 'auctionUnsold':
      return say('feedAuctionUnsold', { space: nameOf(data, line.space) });
    case 'build':
      return say('feedBuild', { name: name(line.seat), space: nameOf(data, line.space), level: levelName(line.level), cost: money(line.cost) });
    case 'sell':
      return say('feedSell', { name: name(line.seat), space: nameOf(data, line.space), level: levelName(line.level), refund: money(line.refund) });
    case 'mortgage':
      return say('feedMortgage', { name: name(line.seat), space: nameOf(data, line.space), amount: money(line.amount) });
    case 'redeem':
      return say('feedRedeem', { name: name(line.seat), space: nameOf(data, line.space), amount: money(line.amount) });
    case 'propose':
      return say('feedPropose', { from: name(line.from), to: name(line.to) });
    case 'trade':
      if (!line.accepted) return say('feedTradeRefused', { from: name(line.from), to: name(line.to) });
      if (line.cash === 0) return say('feedTradeDone', { from: name(line.from), to: name(line.to) });
      return say('feedTradeCash', {
        from: name(line.from),
        to: name(line.to),
        payer: name(line.cash > 0 ? line.from : line.to),
        amount: money(Math.abs(line.cash)),
      });
    case 'rent':
      return line.space === null
        ? say('feedRentAnywhere', { from: name(line.from), to: name(line.to), amount: money(line.amount) })
        : say('feedRent', { from: name(line.from), to: name(line.to), amount: money(line.amount), space: nameOf(data, line.space) });
    case 'pay':
      return line.space === null
        ? say('feedPayBank', { name: name(line.from), amount: money(line.amount) })
        : say('feedPayAt', { name: name(line.from), amount: money(line.amount), space: nameOf(data, line.space) });
    case 'collect':
      return say('feedCollect', { name: name(line.to), amount: money(line.amount) });
    case 'round':
      return say('feedRound', { round: line.round });
    case 'tet':
      return say('feedTet', { round: line.round, bonus: money(line.bonus) });
    case 'out':
      return say('feedOut', { name: name(line.seat) });
    case 'end':
      return line.reason === 'last-standing'
        ? say('feedEndLast', { name: name(line.winner) })
        : say('feedEndRoundCap', { name: name(line.winner) });
  }
}

function cornerName(data: GameData, corner: 'start'): string {
  return data.spaces.find((space) => space.kind === 'corner' && space.corner === corner)?.name ?? '';
}
