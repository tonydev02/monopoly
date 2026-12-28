// Cash moves. Amounts are whole triệu đồng ("tr"). Cash never goes below zero: a payment the player
// cannot make waits as a charge, and rule 1.11 (debt.ts) settles it.
import { getPlayer, replacePlayer, type Charge, type GameState, type PlayerId } from './state.ts';

export function adjustCash(state: GameState, id: PlayerId, delta: number): GameState {
  const player = getPlayer(state, id);
  return replacePlayer(state, { ...player, cash: player.cash + delta });
}

/** Pays the bank immediately: money leaves the game. Use addCharge when the payer may not afford it. */
export function payBank(state: GameState, id: PlayerId, amount: number): GameState {
  return adjustCash(state, id, -amount);
}

/** Pays another player immediately. Use addCharge when the payer may not afford it. */
export function transfer(state: GameState, from: PlayerId, to: PlayerId, amount: number): GameState {
  return adjustCash(adjustCash(state, from, -amount), to, amount);
}

/** Queues a payment that is owed. debt.ts pays it in order, or puts the player into debt (rule 1.11). */
export function addCharge(state: GameState, charge: Charge): GameState {
  return { ...state, charges: [...state.charges, charge] };
}
