// Counts of what a player owns (used by the property tax of rule 1.10).
import type { GameData } from './game-data.ts';
import { getProperty, type GameState, type PlayerId } from './state.ts';

/** Properties owned by the player (mortgaged or not) and their total build levels. */
export function countOwnedBy(
  data: GameData,
  state: GameState,
  owner: PlayerId,
): { count: number; levels: number } {
  let count = 0;
  let levels = 0;
  data.spaces.forEach((_, index) => {
    const property = getProperty(state, index);
    if (property && property.owner === owner) {
      count += 1;
      levels += property.buildLevel;
    }
  });
  return { count, levels };
}
