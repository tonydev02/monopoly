// Test builders for game states. They hold no rules of their own.
import { GAME_DATA } from './game-data.ts';
import {
  createGame,
  type GameState,
  type Outcome,
  type Player,
  type PlayerId,
  type PropertyState,
  type Stage,
  type TurnState,
} from './state.ts';

export function newGame(playerCount = 2, seed = 1): GameState {
  return createGame(GAME_DATA, { seed, playerCount });
}

export function expectOk(outcome: Outcome): GameState {
  if (!outcome.ok) throw new Error(`expected success, got: ${outcome.error}`);
  return outcome.state;
}

export function errorOf(outcome: Outcome): string {
  if (outcome.ok) throw new Error('expected an error, got success');
  return outcome.error;
}

export function withPlayer(state: GameState, id: PlayerId, patch: Partial<Player>): GameState {
  return {
    ...state,
    players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
  };
}

export function withProperty(
  state: GameState,
  space: number,
  patch: Partial<PropertyState>,
): GameState {
  return {
    ...state,
    properties: state.properties.map((p, i) => (i === space && p ? { ...p, ...patch } : p)),
  };
}

export function withTurn(state: GameState, patch: Partial<TurnState>): GameState {
  return { ...state, turn: { ...state.turn, ...patch } };
}

export function withStage(state: GameState, stage: Stage): GameState {
  return withTurn(state, { stage });
}

export function withRound(state: GameState, round: number): GameState {
  return { ...state, round };
}
