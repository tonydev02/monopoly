// The Thống Nhất train (rule 1.8 item 4). A dice roll that lands the player on a station they own, not
// mortgaged, lets them ride at once to another unmortgaged station they own. Nothing happens at the station
// they arrive at: no rent, no purchase.
import type { GameData } from './game-data.ts';
import { moveForward } from './cards.ts';
import { settleCharges } from './debt.ts';
import { fail, getPlayer, getProperty, ok, type GameState, type Outcome, type PlayerId, type Stage } from './state.ts';

function withStage(state: GameState, stage: Stage): GameState {
  return { ...state, turn: { ...state.turn, stage } };
}

function isOwnedUnmortgagedStation(data: GameData, state: GameState, owner: PlayerId, space: number): boolean {
  const property = getProperty(state, space);
  return data.spaces[space]?.kind === 'station' && property !== null && property.owner === owner && !property.mortgaged;
}

/** True when the turn player, having landed on `space` by a dice roll, may ride: the station is theirs and another one is too. */
export function rideOffered(data: GameData, state: GameState, space: number): boolean {
  const me = state.turn.player;
  if (!isOwnedUnmortgagedStation(data, state, me, space)) return false;
  return data.spaces.some((_, index) => index !== space && isOwnedUnmortgagedStation(data, state, me, index));
}

/** Action: ride to another station the turn player owns and has not mortgaged. */
export function ride(data: GameData, state: GameState, space: number): Outcome {
  if (state.turn.stage.kind !== 'ride') return fail('there is no ride to take');
  const me = state.turn.player;
  if (data.spaces[space]?.kind !== 'station') return fail('a ride goes only to a station');
  if (getPlayer(state, me).position === space) return fail('ride to a different station');
  const property = getProperty(state, space);
  if (!property || property.owner !== me) return fail('you do not own that station');
  if (property.mortgaged) return fail('that station is mortgaged');
  // The arrival is not a landing: moveForward with a no-op land collects salary if the way passes Khởi Hành.
  const moved = moveForward(data, withStage(state, { kind: 'resolving', next: null }), space, true, (next) => next);
  return ok(settleCharges(data, moved));
}

/** Action: stay where you are instead of riding. */
export function stay(data: GameData, state: GameState): Outcome {
  if (state.turn.stage.kind !== 'ride') return fail('there is no ride to decline');
  return ok(settleCharges(data, withStage(state, { kind: 'resolving', next: null })));
}
