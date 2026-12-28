// How the game ends (rule 1.12): when one player is left (debt.ts), or at the end of the last round,
// when the highest net worth wins.
import type { GameData } from './game-data.ts';
import { levelCost } from './build.ts';
import { getPlayer, getProperty, type GameState, type PlayerId } from './state.ts';

/** Rule 1.12 item 3: cash, plus each property at its price (40% when mortgaged), plus half the cost of each build level. */
export function netWorth(data: GameData, state: GameState, id: PlayerId): number {
  let total = getPlayer(state, id).cash;
  data.spaces.forEach((entry, index) => {
    const property = getProperty(state, index);
    if (!property || property.owner !== id) return;
    if (entry.kind !== 'street' && entry.kind !== 'station' && entry.kind !== 'market') return;
    total += property.mortgaged ? Math.ceil((entry.price * 40) / 100) : entry.price;
    if (entry.kind === 'street') {
      for (let level = 1; level <= property.buildLevel; level++) total += Math.ceil(levelCost(entry, level) / 2);
    }
  });
  return total;
}

/**
 * Rule 1.12 item 4: the highest net worth wins; a tie goes to the player with more cash, then to the
 * later seat (the one who plays last).
 */
export function roundCapWinner(data: GameData, state: GameState): PlayerId {
  const active = state.seats.filter((id) => !getPlayer(state, id).out);
  const ranked = [...active].sort(
    (a, b) =>
      netWorth(data, state, b) - netWorth(data, state, a) ||
      getPlayer(state, b).cash - getPlayer(state, a).cash ||
      state.seats.indexOf(b) - state.seats.indexOf(a),
  );
  const [winner] = ranked;
  if (winner === undefined) throw new RangeError('no player is left to win');
  return winner;
}

/** Ends the game after the last round (rule 1.12 item 2). */
export function endAtRoundCap(data: GameData, state: GameState): GameState {
  return { ...state, result: { winner: roundCapWinner(data, state), reason: 'round-cap' } };
}
