// Cash moves. Amounts are whole triệu đồng ("tr"). A player's cash may go below zero only in debt (rule 1.11, a later Issue).
import { getPlayer, replacePlayer, type GameState, type PlayerId } from './state.ts';

export function adjustCash(state: GameState, id: PlayerId, delta: number): GameState {
  const player = getPlayer(state, id);
  return replacePlayer(state, { ...player, cash: player.cash + delta });
}

/** Pays the bank: money leaves the game. */
export function payBank(state: GameState, id: PlayerId, amount: number): GameState {
  return adjustCash(state, id, -amount);
}

/** Pays another player. */
export function transfer(state: GameState, from: PlayerId, to: PlayerId, amount: number): GameState {
  return adjustCash(adjustCash(state, from, -amount), to, amount);
}
