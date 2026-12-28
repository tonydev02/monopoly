// Buying and auctions (rule 1.3). An auction is a sequence of calls: each call is a bid or a pass.
import type { GameData } from './game-data.ts';
import { adjustCash } from './money.ts';
import { assignOwner, priceAt } from './property.ts';
import {
  fail,
  finishSteps,
  getPlayer,
  ok,
  type Auction,
  type GameState,
  type Outcome,
  type PlayerId,
} from './state.ts';

/** The next player clockwise from `from` who has not passed. `from` is last if it is the only one left. */
function nextCaller(seats: readonly PlayerId[], from: PlayerId, passed: readonly PlayerId[]): PlayerId {
  const start = seats.indexOf(from);
  for (let step = 1; step <= seats.length; step++) {
    const candidate = seats[(start + step) % seats.length];
    if (candidate !== undefined && !passed.includes(candidate)) return candidate;
  }
  return from;
}

function withAuction(state: GameState, auction: Auction): GameState {
  return { ...state, turn: { ...state.turn, stage: { kind: 'auction', auction } } };
}

function awardAtAuction(state: GameState, space: number, buyer: PlayerId, amount: number): GameState {
  return finishSteps(assignOwner(adjustCash(state, buyer, -amount), space, buyer));
}

/** After a bid or a pass: award the property, end with no buyer, or wait for the next call. */
function advance(state: GameState, auction: Auction): GameState {
  const active = state.seats.filter((p) => !auction.passed.includes(p));
  if (auction.high && active.length === 1 && active[0] === auction.high.player) {
    return awardAtAuction(state, auction.space, auction.high.player, auction.high.amount);
  }
  if (active.length === 0) return finishSteps(state); // nobody bid: the property stays unowned
  return withAuction(state, { ...auction, caller: nextCaller(state.seats, auction.caller, auction.passed) });
}

export function buy(data: GameData, state: GameState): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'buy') return fail('there is nothing to buy');
  const price = priceAt(data, stage.space);
  if (price === null) return fail('there is nothing to buy');
  const buyer = state.turn.player;
  if (getPlayer(state, buyer).cash < price) return fail('not enough cash to buy this');
  return ok(finishSteps(assignOwner(adjustCash(state, buyer, -price), stage.space, buyer)));
}

export function decline(state: GameState): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'buy') return fail('there is nothing to decline');
  const caller = nextCaller(state.seats, state.turn.player, []);
  return ok(withAuction(state, { space: stage.space, caller, passed: [], high: null }));
}

export function bid(data: GameData, state: GameState, amount: number): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'auction') return fail('there is no auction to bid in');
  const auction = stage.auction;
  const price = priceAt(data, auction.space) ?? 0;
  const minimum = auction.high
    ? auction.high.amount + data.auction.minimumRaise
    : Math.ceil((price * data.auction.openingBidPercent) / 100);
  if (!Number.isInteger(amount)) return fail('bid must be a whole number of tr');
  if (amount < minimum) return fail(`bid is below the minimum of ${minimum}`);
  if (amount > getPlayer(state, auction.caller).cash) return fail('bid is more than your cash');
  return ok(advance(state, { ...auction, high: { player: auction.caller, amount } }));
}

export function passBid(state: GameState): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'auction') return fail('there is no auction to pass in');
  const auction = stage.auction;
  return ok(advance(state, { ...auction, passed: [...auction.passed, auction.caller] }));
}
