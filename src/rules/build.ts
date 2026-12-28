// Building and selling (rule 1.6). The player builds in business steps 2 and 6 (rule 1.2) and never
// in a Tết round (rule 1.5 item 3). The `...For` functions take the owner, so the debt rules (1.11)
// can sell levels for a debtor.
import type { GameData, StreetSpace } from './game-data.ts';
import { isTetRound } from './calendar.ts';
import { cityStreets, ownsWholeCity } from './city.ts';
import { keptWithBenefit, useKept } from './cards.ts';
import { adjustCash } from './money.ts';
import { fail, getPlayer, getProperty, inBusinessStep, ok, patchProperty, type GameState, type Outcome, type PlayerId } from './state.ts';

const TOP_LEVEL = 4;

function streetAt(data: GameData, space: number): StreetSpace | null {
  const entry = data.spaces[space];
  return entry?.kind === 'street' ? entry : null;
}

/** Cost to reach `level`: the stall for level 1, the floor cost for levels 2 to 4 (rule 1.6). */
export function levelCost(street: StreetSpace, level: number): number {
  return level === 1 ? street.stallCost : street.floorCost;
}

/** What a sale of one level from `level` returns: half its cost, rounded up (rule 1.6 item 4). */
export function saleValue(data: GameData, street: StreetSpace, level: number): number {
  return Math.ceil((levelCost(street, level) * data.sellBackPercent) / 100);
}

/** Even-building rule (1.6 item 2): with `space` at `level`, the city's highest and lowest levels differ by at most 1. */
function evenAfter(data: GameData, state: GameState, group: string, space: number, level: number): boolean {
  const levels = cityStreets(data, group).map((index) =>
    index === space ? level : (getProperty(state, index)?.buildLevel ?? 0),
  );
  return Math.max(...levels) - Math.min(...levels) <= 1;
}

/** Builds one level for `owner` on a street. The step and the Tết rule are checked by `build`. */
export function buildFor(data: GameData, state: GameState, owner: PlayerId, space: number): Outcome {
  const street = streetAt(data, space);
  if (!street) return fail('only a street can be built on');
  const property = getProperty(state, space);
  if (!property || property.owner !== owner) return fail('you do not own this street');
  if (property.mortgaged) return fail('a mortgaged street cannot be built on');
  if (property.buildLevel >= TOP_LEVEL) return fail('this street already has a hotel');
  const level = property.buildLevel + 1;
  const whole = ownsWholeCity(data, state, owner, street.group);
  if (level >= 2 && !whole) return fail('a tube house or hotel needs the whole city');
  if (whole && !evenAfter(data, state, street.group, space, level)) {
    return fail('even-building rule: the city would be uneven');
  }
  // A kept card "Thợ quen" makes the next single level cost half, rounded up, and is then discarded.
  const discount = keptWithBenefit(data, state, owner, 'halfNextBuild');
  const cost = discount ? Math.ceil(levelCost(street, level) / 2) : levelCost(street, level);
  if (getPlayer(state, owner).cash < cost) return fail('not enough cash to build');
  const built = adjustCash(patchProperty(state, space, { buildLevel: level }), owner, -cost);
  return ok(discount ? useKept(built, owner, discount) : built);
}

/** Sells one level back to the bank for `owner` (rule 1.6 item 4). */
export function sellFor(data: GameData, state: GameState, owner: PlayerId, space: number): Outcome {
  const street = streetAt(data, space);
  if (!street) return fail('only a street can be sold from');
  const property = getProperty(state, space);
  if (!property || property.owner !== owner) return fail('you do not own this street');
  const level = property.buildLevel;
  if (level === 0) return fail('there is no building to sell here');
  if (ownsWholeCity(data, state, owner, street.group) && !evenAfter(data, state, street.group, space, level - 1)) {
    return fail('even-building rule: the city would be uneven');
  }
  const value = saleValue(data, street, level);
  return ok(adjustCash(patchProperty(state, space, { buildLevel: level - 1 }), owner, value));
}

/** Action: build one level on the turn player's street, in business step 2 or 6 and not in Tết. */
export function build(data: GameData, state: GameState, space: number): Outcome {
  if (!inBusinessStep(state)) return fail('buildings go up only in business step 2 or 6 of the turn');
  if (isTetRound(data, state.round)) return fail('nobody may build in a Tết round');
  return buildFor(data, state, state.turn.player, space);
}

/** Action: sell one level on the turn player's street, in business steps, at the buy step, or when a card asks. */
export function sell(data: GameData, state: GameState, space: number): Outcome {
  const kind = state.turn.stage.kind;
  if (!inBusinessStep(state) && kind !== 'buy' && kind !== 'sellLevel') {
    return fail('buildings are sold only in business steps, at the buy step, or when a card asks');
  }
  return sellFor(data, state, state.turn.player, space);
}
