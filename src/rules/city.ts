// A city is a group of streets. Rent (1.4), building (1.6) and mortgage (1.7) all ask whether
// one owner holds a whole city.
import type { GameData } from './game-data.ts';
import { getProperty, type GameState, type PlayerId } from './state.ts';

/** Board indices of the streets in a city (group), in board order. */
export function cityStreets(data: GameData, group: string): number[] {
  return data.spaces.flatMap((space, index) =>
    space.kind === 'street' && space.group === group ? [index] : [],
  );
}

/** True when the owner holds every street of the city and none of them is mortgaged. */
export function ownsWholeCity(data: GameData, state: GameState, owner: PlayerId, group: string): boolean {
  return cityStreets(data, group).every((index) => {
    const property = getProperty(state, index);
    return property !== null && property.owner === owner && !property.mortgaged;
  });
}
