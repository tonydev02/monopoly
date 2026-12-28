// Test builders for game states. They hold no rules of their own.
import { GAME_DATA, type DeckId } from './game-data.ts';
import {
  createGame,
  getPlayer,
  type Charge,
  type GameState,
  type Outcome,
  type Player,
  type PlayerId,
  type PropertyState,
  type Stage,
  type TurnState,
} from './state.ts';
import { applyAction, type Action } from './turn.ts';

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

/** Adds one payment the player owes, as if a rule had just charged it. */
export function withCharge(state: GameState, charge: Charge): GameState {
  return { ...state, charges: [...state.charges, charge] };
}

/**
 * A simple policy that always makes a legal choice, so whole games can be played through the rules.
 * It pays debts by autoLiquidate, buys what it can afford, and ends each turn.
 */
export function chooseAction(state: GameState): Action {
  if (state.charges.length > 0) {
    const owed = state.charges[0];
    const cancels = owed?.kind === 'rent' && getPlayer(state, owed.from).kept.some((card) => {
      const effect = GAME_DATA.decks[card.deck][card.index]?.effect;
      return effect?.kind === 'keep' && effect.benefit === 'cancelRentOwed';
    });
    return cancels ? { type: 'useRentCard' } : { type: 'autoLiquidate' };
  }
  const stage = state.turn.stage;
  const me = getPlayer(state, state.turn.player);
  switch (stage.kind) {
    case 'road':
      return me.road === 'jam'
        ? { type: 'road', choice: me.cash >= 50 ? 'xe-om' : 'lose-roll' }
        : { type: 'road', choice: 'take-pass' };
    case 'roll':
      return { type: 'roll' };
    case 'buy': {
      const entry = GAME_DATA.spaces[stage.space];
      const price = entry && 'price' in entry ? entry.price : 0;
      return me.cash >= price ? { type: 'buy' } : { type: 'decline' };
    }
    case 'auction': {
      const { auction } = stage;
      const minimum = auction.high
        ? auction.high.amount + GAME_DATA.auction.minimumRaise
        : Math.ceil((spacePrice(auction.space) * GAME_DATA.auction.openingBidPercent) / 100);
      const caller = getPlayer(state, auction.caller);
      return auction.high === null && caller.cash >= minimum
        ? { type: 'bid', amount: minimum }
        : { type: 'passBid' };
    }
    case 'after':
      for (let space = 0; space < GAME_DATA.spaces.length; space++) {
        if (applyAction(GAME_DATA, state, { type: 'build', space }).ok) return { type: 'build', space };
      }
      return { type: 'endTurn' };
    case 'choose':
      return { type: 'chooseSpace', space: (me.position + 7) % GAME_DATA.spaces.length };
    case 'ride':
      return { type: 'stay' };
    case 'trade':
      return { type: 'answerTrade', accept: false };
    case 'sellLevel':
      for (let space = 0; space < GAME_DATA.spaces.length; space++) {
        if (applyAction(GAME_DATA, state, { type: 'sell', space }).ok) return { type: 'sell', space };
      }
      throw new Error('no building to sell');
    default:
      throw new Error(`the policy has no action for the ${stage.kind} stage`);
  }
}

function spacePrice(space: number): number {
  const entry = GAME_DATA.spaces[space];
  return entry && 'price' in entry ? entry.price : 0;
}

/** Puts one card on top of its deck; the other cards keep their order. */
export function withDeckTop(state: GameState, deck: DeckId, index: number): GameState {
  const piles = state.decks[deck];
  return {
    ...state,
    decks: { ...state.decks, [deck]: { draw: [index, ...piles.draw.filter((i) => i !== index)], discard: piles.discard } },
  };
}
