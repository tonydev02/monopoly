// What a space does to the player who lands on it (turn step 4): corners (rule 1.9) and fees (rule 1.10).
// Rent and fees are owed as charges, so a player who cannot pay goes into debt (rule 1.11).
import type { GameData } from './game-data.ts';
import { drawAndApply } from './cards.ts';
import { addCharge } from './money.ts';
import { rentDue } from './rent.ts';
import { countOwnedBy } from './owned.ts';
import { getPlayer, getProperty, replacePlayer, type GameState, type RoadTrouble } from './state.ts';

function endMovementWithRoad(state: GameState, road: Exclude<RoadTrouble, 'none'>): GameState {
  const id = state.turn.player;
  const player = getPlayer(state, id);
  const moved = replacePlayer(state, { ...player, road });
  return { ...moved, turn: { ...moved.turn, movementEnded: true } };
}

/** Rule 1.10 item 2: 10 tr per property owned plus 10 tr per build level, at most 250 tr. */
function propertyTaxDue(data: GameData, state: GameState): number {
  const { count, levels } = countOwnedBy(data, state, state.turn.player);
  const due = data.propertyTax.perProperty * count + data.propertyTax.perBuildLevel * levels;
  return Math.min(data.propertyTax.max, due);
}

function chargeBank(state: GameState, amount: number): GameState {
  return amount > 0 ? addCharge(state, { from: state.turn.player, to: 'bank', amount, kind: 'other' }) : state;
}

function landOnProperty(data: GameData, state: GameState, space: number): GameState {
  const id = state.turn.player;
  const property = getProperty(state, space);
  if (!property) return state;
  if (property.owner === null) {
    return { ...state, turn: { ...state.turn, stage: { kind: 'buy', space } } };
  }
  if (property.owner === id) return state;
  const amount = rentDue(data, state, id, space);
  return amount > 0
    ? addCharge(state, { from: id, to: property.owner, amount, kind: 'rent' })
    : state;
}

/**
 * Applies the landing on `space`. When the player must decide whether to buy, the stage becomes
 * 'buy' and the caller waits for that decision before finishing the turn's steps.
 */
export function landOn(data: GameData, state: GameState, space: number): GameState {
  const entry = data.spaces[space];
  if (!entry) throw new RangeError(`no space ${space}`);
  switch (entry.kind) {
    case 'corner':
      if (entry.corner === 'traffic-jam') return endMovementWithRoad(state, 'jam');
      if (entry.corner === 'mountain-pass') return endMovementWithRoad(state, 'pass');
      return state;
    case 'fee':
      return chargeBank(state, entry.fee === 'toll' ? data.tollFee : propertyTaxDue(data, state));
    case 'deck':
      return drawAndApply(data, state, entry.deck, (next, space) => landOn(data, next, space));
    case 'street':
    case 'station':
    case 'market':
      return landOnProperty(data, state, space);
  }
}
