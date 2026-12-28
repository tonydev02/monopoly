// Rent (rule 1.4). Pure: it returns the amount a visitor owes when landing on a space.
import type { GameData } from './game-data.ts';
import { isTetRound } from './calendar.ts';
import { countUnmortgaged } from './property.ts';
import { getPlayer, getProperty, type GameState, type PlayerId } from './state.ts';

function pick(values: readonly number[], index: number): number {
  const value = values[index];
  if (value === undefined) throw new RangeError(`no rent entry at ${index}`);
  return value;
}

/** True when the owner holds every street of the city, none mortgaged. */
function ownsWholeCity(data: GameData, state: GameState, owner: PlayerId, group: string): boolean {
  return data.spaces.every((space, index) => {
    if (space.kind !== 'street' || space.group !== group) return true;
    const property = getProperty(state, index);
    return property !== null && property.owner === owner && !property.mortgaged;
  });
}

/**
 * Rent owed by `visitor` for landing on `space`. Zero when the space is unowned,
 * mortgaged, not a property, or owned by the visitor.
 */
export function rentDue(data: GameData, state: GameState, visitor: PlayerId, space: number): number {
  const entry = data.spaces[space];
  const property = getProperty(state, space);
  if (!entry || !property || property.owner === null || property.owner === visitor || property.mortgaged) {
    return 0;
  }
  const owner = property.owner;
  const tet = isTetRound(data, state.round);
  const withTet = (amount: number) => (tet ? Math.ceil(amount * data.tetRentMultiplier) : amount);

  switch (entry.kind) {
    case 'street': {
      const wholeCity = property.buildLevel === 0 && ownsWholeCity(data, state, owner, entry.group);
      return withTet(wholeCity ? entry.wholeCityRent : pick(entry.rent, property.buildLevel));
    }
    case 'station': {
      const count = countUnmortgaged(data, state, owner, 'station');
      return withTet(pick(data.stationRentByOwned, count - 1));
    }
    case 'market': {
      const count = countUnmortgaged(data, state, owner, 'market');
      const rule = count >= 2 ? data.marketRent.bothOwned : data.marketRent.oneOwned;
      const cash = getPlayer(state, visitor).cash;
      const share = Math.ceil((cash * rule.percent) / 100);
      return Math.min(rule.max, Math.max(rule.min, share));
    }
    default:
      return 0;
  }
}
