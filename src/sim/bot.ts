// The baseline bot (monopoly-6). It lives in the simulator, not in the rules: it picks one of the
// actions the rules accept, and every pick is first checked with applyAction, so it can only play
// legal moves. The numbers below are the bot's own settings, not rules, and they are not in the data file.
import { applyAction, type Action, type GameState, type RoadChoice } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { levelCost } from '../rules/build.ts';
import { cityStreets } from '../rules/city.ts';
import { priceAt } from '../rules/property.ts';
import { getPlayer, getProperty, type Auction, type Offer } from '../rules/state.ts';

/** Cash the bot keeps after any voluntary spend, in tr. */
export const CASH_RESERVE = 200;
/** An auction bid stops at this share of the list price. */
export const AUCTION_CEILING_PERCENT = 100;
/** The bot offers this share of the list price in cash for the street that completes its city. */
export const TRADE_PREMIUM_PERCENT = 120;

const TOP_LEVEL = 4;

/** Returns the bot's action for the decision the state is waiting on. Throws only if no legal action exists. */
export function chooseBotAction(data: GameData, state: GameState): Action {
  if (state.charges.length > 0) {
    return must(firstLegal(data, state, [{ type: 'useRentCard' }, { type: 'autoLiquidate' }]), 'debt');
  }
  const stage = state.turn.stage;
  const me = getPlayer(state, state.turn.player);
  switch (stage.kind) {
    case 'road':
      return must(roadAction(data, state, me.road === 'jam'), 'road');
    case 'roll':
      if (state.turn.rolls === 0) {
        const business = businessAction(data, state);
        if (business) return business;
      }
      return { type: 'roll' };
    case 'after':
      return businessAction(data, state) ?? { type: 'endTurn' };
    case 'buy': {
      const price = priceAt(data, stage.space) ?? 0;
      return me.cash - price >= CASH_RESERVE ? { type: 'buy' } : { type: 'decline' };
    }
    case 'auction':
      return auctionAction(data, state, stage.auction);
    case 'choose':
      return must(firstLegal(data, state, chooseSpaceCandidates(data, state)), 'choose');
    case 'ride':
      return { type: 'stay' };
    case 'trade':
      return { type: 'answerTrade', accept: offerValue(data, stage.trade.give) > offerValue(data, stage.trade.get) };
    case 'sellLevel':
      return must(
        firstLegal(data, state, ownedSpaces(data, state, me.id).map((space): Action => ({ type: 'sell', space }))),
        'sell',
      );
    default:
      throw new Error(`the bot has no action for the ${stage.kind} stage`);
  }
}

function must(action: Action | null, what: string): Action {
  if (!action) throw new Error(`the bot has no legal ${what} action`);
  return action;
}

/** The first candidate the rules accept, or null. Each candidate is checked with applyAction. */
function firstLegal(data: GameData, state: GameState, candidates: readonly Action[]): Action | null {
  return candidates.find((action) => applyAction(data, state, action).ok) ?? null;
}

function ownedSpaces(data: GameData, state: GameState, id: number): number[] {
  return data.spaces.flatMap((_, index) => (getProperty(state, index)?.owner === id ? [index] : []));
}

function offerValue(data: GameData, offer: Offer): number {
  return offer.cash + offer.spaces.reduce((sum, space) => sum + (priceAt(data, space) ?? 0), 0);
}

function roadAction(data: GameData, state: GameState, jam: boolean): Action | null {
  const me = getPlayer(state, state.turn.player);
  const fee = jam ? data.trafficJamReleaseFee : data.passTunnelFee;
  const paid: RoadChoice = jam ? 'xe-om' : 'tunnel';
  const free: RoadChoice = jam ? 'lose-roll' : 'take-pass';
  const choices: RoadChoice[] = [
    'use-card',
    ...(me.cash - fee >= CASH_RESERVE ? [paid] : []),
    free,
  ];
  return firstLegal(data, state, choices.map((choice) => ({ type: 'road', choice })));
}

/** The caller bids the minimum while it is at or under the ceiling, otherwise passes. */
function auctionAction(data: GameData, state: GameState, auction: Auction): Action {
  const price = priceAt(data, auction.space) ?? 0;
  const caller = getPlayer(state, auction.caller);
  const ceiling = Math.min(Math.floor((price * AUCTION_CEILING_PERCENT) / 100), caller.cash - CASH_RESERVE);
  const minimum = auction.high
    ? auction.high.amount + data.auction.minimumRaise
    : Math.ceil((price * data.auction.openingBidPercent) / 100);
  return minimum <= ceiling ? { type: 'bid', amount: minimum } : { type: 'passBid' };
}

/**
 * Business steps (rule 1.2 steps 2 and 6): redeem, build, then propose a trade. The bot never mortgages on
 * its own: a mortgage pays half the price and redeeming costs 60%, so it loses money on every cycle. Only a
 * debt makes it mortgage (rule 1.11, automatic liquidation).
 */
function businessAction(data: GameData, state: GameState): Action | null {
  return redeemAction(data, state) ?? buildAction(data, state) ?? tradeAction(data, state);
}

function propertyValue(data: GameData, space: number, field: 'mortgage' | 'redeem'): number {
  const entry = data.spaces[space];
  return entry && (entry.kind === 'street' || entry.kind === 'station' || entry.kind === 'market') ? entry[field] : 0;
}

function redeemAction(data: GameData, state: GameState): Action | null {
  const me = state.turn.player;
  const cash = getPlayer(state, me).cash;
  const candidates = ownedSpaces(data, state, me)
    .filter((space) => getProperty(state, space)?.mortgaged)
    .map((space) => ({ space, cost: propertyValue(data, space, 'redeem') }))
    .filter((entry) => cash - entry.cost >= CASH_RESERVE)
    .sort((a, b) => b.cost - a.cost || a.space - b.space)
    .map((entry): Action => ({ type: 'redeem', space: entry.space }));
  return firstLegal(data, state, candidates);
}

/** Fewest levels first, so that a city grows evenly; then the best extra rent per tr spent. */
function buildAction(data: GameData, state: GameState): Action | null {
  const me = state.turn.player;
  const cash = getPlayer(state, me).cash;
  const candidates = ownedSpaces(data, state, me).flatMap((space) => {
    const entry = data.spaces[space];
    const property = getProperty(state, space);
    if (entry?.kind !== 'street' || !property || property.buildLevel >= TOP_LEVEL) return [];
    const level = property.buildLevel + 1;
    const cost = levelCost(entry, level);
    if (cash - cost < CASH_RESERVE) return [];
    const gain = (entry.rent[level] ?? 0) - (entry.rent[level - 1] ?? 0);
    return [{ space, level, value: gain / cost }];
  });
  candidates.sort((a, b) => a.level - b.level || b.value - a.value || a.space - b.space);
  return firstLegal(
    data,
    state,
    candidates.map((entry): Action => ({ type: 'build', space: entry.space })),
  );
}

/** Proposes to buy, for cash, the one street that would complete a city the bot is building. */
function tradeAction(data: GameData, state: GameState): Action | null {
  const me = state.turn.player;
  const cash = getPlayer(state, me).cash;
  const candidates: Action[] = [];
  data.spaces.forEach((entry, space) => {
    if (entry.kind !== 'street') return;
    const property = getProperty(state, space);
    if (!property || property.owner === null || property.owner === me) return;
    if (getPlayer(state, property.owner).out) return;
    const others = cityStreets(data, entry.group).filter((index) => index !== space);
    if (!others.every((index) => getProperty(state, index)?.owner === me)) return;
    const offer = Math.ceil((entry.price * TRADE_PREMIUM_PERCENT) / 100);
    if (cash - offer < CASH_RESERVE) return;
    candidates.push({
      type: 'propose',
      trade: { to: property.owner, give: { spaces: [], cash: offer }, get: { spaces: [space], cash: 0 } },
    });
  });
  return firstLegal(data, state, candidates);
}

/** An unowned property first (dearest first), then the other spaces in board order. */
function chooseSpaceCandidates(data: GameData, state: GameState): Action[] {
  const value = (space: number) => {
    const property = getProperty(state, space);
    return property && property.owner === null ? (priceAt(data, space) ?? 0) : 0;
  };
  return data.spaces
    .map((_, space) => space)
    .sort((a, b) => value(b) - value(a) || a - b)
    .map((space): Action => ({ type: 'chooseSpace', space }));
}
