// Helpers for streets, stations and markets. Their numbers come from the data file.
import type { GameData, Space } from './game-data.ts';
import { getProperty, type GameState, type PlayerId } from './state.ts';

/** Price of a street, station or market; null for any other space. */
export function priceOf(space: Space): number | null {
  return space.kind === 'street' || space.kind === 'station' || space.kind === 'market'
    ? space.price
    : null;
}

/** Price of the property on board space `index`; null when the space is not a property. */
export function priceAt(data: GameData, index: number): number | null {
  const space = data.spaces[index];
  return space ? priceOf(space) : null;
}

export function assignOwner(state: GameState, space: number, owner: PlayerId): GameState {
  const property = getProperty(state, space);
  if (!property) throw new RangeError(`space ${space} is not a property`);
  return {
    ...state,
    properties: state.properties.map((p, i) => (i === space ? { ...property, owner } : p)),
  };
}

/** How many unmortgaged stations or markets the owner holds. */
export function countUnmortgaged(
  data: GameData,
  state: GameState,
  owner: PlayerId,
  kind: 'station' | 'market',
): number {
  return data.spaces.reduce((count, space, index) => {
    if (space.kind !== kind) return count;
    const property = getProperty(state, index);
    return property && property.owner === owner && !property.mortgaged ? count + 1 : count;
  }, 0);
}
