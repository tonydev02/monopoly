// Mortgage (rule 1.7): half a property's price from the bank; redeemed for 60% of its price.
import type { GameData } from './game-data.ts';
import { cityStreets } from './city.ts';
import { adjustCash } from './money.ts';
import {
  fail,
  getPlayer,
  getProperty,
  inBusinessStep,
  ok,
  patchProperty,
  type GameState,
  type Outcome,
  type PlayerId,
} from './state.ts';

/** Mortgages `owner`'s property on `space` (rule 1.7 item 1). The step is checked by `mortgage`. */
export function mortgageFor(data: GameData, state: GameState, owner: PlayerId, space: number): Outcome {
  const entry = data.spaces[space];
  if (!entry || (entry.kind !== 'street' && entry.kind !== 'station' && entry.kind !== 'market')) {
    return fail('only a street, station or market can be mortgaged');
  }
  const property = getProperty(state, space);
  if (!property || property.owner !== owner) return fail('you do not own this property');
  if (property.mortgaged) return fail('this property is already mortgaged');
  if (entry.kind === 'street') {
    const built = cityStreets(data, entry.group).some((index) => {
      const other = getProperty(state, index);
      return other !== null && other.owner === owner && other.buildLevel > 0;
    });
    if (built) return fail('a street can be mortgaged only when no street you own in its city has a building');
  }
  return ok(adjustCash(patchProperty(state, space, { mortgaged: true }), owner, entry.mortgage));
}

/** Redeems `owner`'s mortgaged property on `space` for 60% of its price (rule 1.7 item 3). */
export function redeemFor(data: GameData, state: GameState, owner: PlayerId, space: number): Outcome {
  const entry = data.spaces[space];
  if (!entry || (entry.kind !== 'street' && entry.kind !== 'station' && entry.kind !== 'market')) {
    return fail('only a street, station or market can be redeemed');
  }
  const property = getProperty(state, space);
  if (!property || property.owner !== owner) return fail('you do not own this property');
  if (!property.mortgaged) return fail('this property is not mortgaged');
  if (getPlayer(state, owner).cash < entry.redeem) return fail('not enough cash to redeem this property');
  return ok(adjustCash(patchProperty(state, space, { mortgaged: false }), owner, -entry.redeem));
}

/** Action: mortgage on the turn player's property, in business steps or at the buy step. */
export function mortgage(data: GameData, state: GameState, space: number): Outcome {
  if (!inBusinessStep(state) && state.turn.stage.kind !== 'buy') {
    return fail('mortgages are made in business steps, or at the buy step to raise cash');
  }
  return mortgageFor(data, state, state.turn.player, space);
}

/** Action: redeem on the turn player's property, in business step 2 or 6. */
export function redeem(data: GameData, state: GameState, space: number): Outcome {
  if (!inBusinessStep(state)) return fail('a property is redeemed only in business step 2 or 6');
  return redeemFor(data, state, state.turn.player, space);
}
