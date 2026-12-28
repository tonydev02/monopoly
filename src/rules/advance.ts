// What happens once a turn's steps are done: the next player's turn, and the Tết bonus (rule 1.5).
import type { GameData } from './game-data.ts';
import { isTetRound } from './calendar.ts';
import { adjustCash } from './money.ts';
import { endAtRoundCap } from './ending.ts';
import { finishSteps, startNextTurn, type GameState } from './state.ts';

function withTurnStage(state: GameState, stage: GameState['turn']['stage']): GameState {
  return { ...state, turn: { ...state.turn, stage } };
}

/**
 * Ends the landing step once its payments are settled. A 'resolving' stage finishes the turn's
 * steps (or moves to the stage it names, such as a roll after Kẹt Xe). Any other stage is waiting
 * for a choice, so nothing changes. A player who went out ends their turn here.
 */
export function completeSteps(data: GameData, state: GameState): GameState {
  if (state.result) return state;
  const stage = state.turn.stage;
  if (stage.kind !== 'resolving') return state;
  if (state.players[state.turn.player]?.out) return advanceTurn(data, state);
  return stage.next ? withTurnStage(state, stage.next) : finishSteps(state);
}

/** Turn step 6 ends the turn. A Tết round starts with the bonus for every player still in the game. */
export function advanceTurn(data: GameData, state: GameState): GameState {
  const next = startNextTurn(state);
  if (next.round > data.roundCap) return endAtRoundCap(data, next);
  if (next.round === state.round || !isTetRound(data, next.round)) return next;
  return next.players.reduce(
    (current, player) => (player.out ? current : adjustCash(current, player.id, data.tetBonus)),
    next,
  );
}
