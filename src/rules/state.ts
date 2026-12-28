// Game state: the shape of a game, its setup, and the small state steps every rule uses.
import type { DeckId, GameData, Space } from './game-data.ts';
import { randomInt, seedRandom, shuffle, type RandomState } from './random.ts';

export type PlayerId = number;
export type RoadTrouble = 'none' | 'jam' | 'pass';

/** A card held until it is used ("Keep"). `index` is its place in the deck's card list. */
export interface KeptCard {
  readonly deck: DeckId;
  readonly index: number;
}

export interface Player {
  readonly id: PlayerId;
  /** Never below zero: owing more than this is debt (rule 1.11, see debt.ts). */
  readonly cash: number;
  readonly position: number;
  /** Held by Kẹt Xe ('jam') or slowed by Đèo Hải Vân ('pass') until step 1 of the next turn. */
  readonly road: RoadTrouble;
  /** A bot plays through the same actions as a human (rule 1.1 item 1). */
  readonly bot: boolean;
  /** Out of the game (rule 1.11): takes no more turns. */
  readonly out: boolean;
  readonly kept: readonly KeptCard[];
}

/** Card order in one deck: `draw` is the pile to draw from, first entry on top. */
export interface DeckPiles {
  readonly draw: readonly number[];
  readonly discard: readonly number[];
}

export interface PropertyState {
  readonly owner: PlayerId | null;
  readonly mortgaged: boolean;
  /** 0 to 4. Building is rule 1.6, a later Issue; rent reads this value. */
  readonly buildLevel: number;
}

export interface Auction {
  readonly space: number;
  /** The player whose call it is. */
  readonly caller: PlayerId;
  readonly passed: readonly PlayerId[];
  readonly high: { readonly player: PlayerId; readonly amount: number } | null;
}

export type Stage =
  | { readonly kind: 'road' }
  | { readonly kind: 'roll'; readonly dice: 1 | 2 }
  | { readonly kind: 'buy'; readonly space: number }
  | { readonly kind: 'auction'; readonly auction: Auction }
  /** Vé máy bay: the player chooses any space to move to (rule 3.6). */
  | { readonly kind: 'choose'; readonly collectSalary: boolean }
  /** Giải tỏa mặt bằng: the player must sell one level (rule 3.6). */
  | { readonly kind: 'sellLevel' }
  /** The Thống Nhất train: the player may ride to another station they own (rule 1.8 item 4). */
  | { readonly kind: 'ride' }
  /** A proposal waiting for the other player's answer; `back` is the business step to return to (rule 1.8). */
  | { readonly kind: 'trade'; readonly trade: Trade; readonly back: Stage }
  /** A step is being carried out. `next` is the stage to enter when its payments are settled (null: finish the dice steps). */
  | { readonly kind: 'resolving'; readonly next: { readonly kind: 'roll'; readonly dice: 1 | 2 } | null }
  | { readonly kind: 'after' };

/** A payment owed: to another player, or to the bank (`to: 'bank'`). Charges are settled in order (rule 1.11). */
export interface Charge {
  readonly from: PlayerId;
  readonly to: PlayerId | 'bank';
  readonly amount: number;
  /** Rent can be cancelled by a kept card while in debt (rule 3.5, Khách quen). */
  readonly kind: 'rent' | 'other';
}

/** What one side of a trade gives: properties (board indices) and cash. */
export interface Offer {
  readonly spaces: readonly number[];
  readonly cash: number;
}

/** A proposal from the turn player to `to`: `give` comes from the turn player, `get` from `to`. */
export interface Trade {
  readonly to: PlayerId;
  readonly give: Offer;
  readonly get: Offer;
}

/** How the game ended (rule 1.12). */
export interface Result {
  readonly winner: PlayerId;
  readonly reason: 'last-standing' | 'round-cap';
}

export interface TurnState {
  readonly player: PlayerId;
  readonly stage: Stage;
  /** Rolls made so far this turn: at most 2 (the first roll and one extra on doubles). */
  readonly rolls: number;
  readonly lastRollDoubles: boolean;
  /** Landed on Kẹt Xe or Đèo Hải Vân this turn, so no extra roll. */
  readonly movementEnded: boolean;
  /** Trade proposals made this turn (at most three, rule 1.8). */
  readonly proposals: number;
}

export interface GameState {
  readonly random: RandomState;
  /** Both card decks, shuffled at setup (rule 1.1 item 4). */
  readonly decks: Readonly<Record<DeckId, DeckPiles>>;
  /** Payments still owed, in order. While any is owed the player is in debt (rule 1.11). */
  readonly charges: readonly Charge[];
  /** Set when the game is over (rule 1.12); no action is accepted after that. */
  readonly result: Result | null;
  /** Starts at 1. A round ends when every player has had one turn. */
  readonly round: number;
  /** Play order: seats[0] plays first, then clockwise through the array. */
  readonly seats: readonly PlayerId[];
  readonly seatIndex: number;
  /** Indexed by player id. */
  readonly players: readonly Player[];
  /** Indexed by board space. Null for spaces that are not streets, stations or markets. */
  readonly properties: readonly (PropertyState | null)[];
  readonly turn: TurnState;
}

export type Outcome = { readonly ok: true; readonly state: GameState } | { readonly ok: false; readonly error: string };

export function ok(state: GameState): Outcome {
  return { ok: true, state };
}

export function fail(error: string): Outcome {
  return { ok: false, error };
}

export function getPlayer(state: GameState, id: PlayerId): Player {
  const player = state.players[id];
  if (!player) throw new RangeError(`no player ${id}`);
  return player;
}

export function getProperty(state: GameState, space: number): PropertyState | null {
  return state.properties[space] ?? null;
}

export function replacePlayer(state: GameState, next: Player): GameState {
  return { ...state, players: state.players.map((p) => (p.id === next.id ? next : p)) };
}

export function isPropertySpace(space: Space): boolean {
  return space.kind === 'street' || space.kind === 'station' || space.kind === 'market';
}

export function newTurn(player: Player): TurnState {
  return {
    player: player.id,
    stage: player.road === 'none' ? { kind: 'roll', dice: 2 } : { kind: 'road' },
    rolls: 0,
    lastRollDoubles: false,
    movementEnded: false,
    proposals: 0,
  };
}

export interface CreateOptions {
  readonly seed: number;
  readonly playerCount: number;
  /** One flag per player: true for a bot. Default: every player is a human. */
  readonly bots?: readonly boolean[];
}

export function createGame(data: GameData, options: CreateOptions): GameState {
  if (!Number.isInteger(options.playerCount) || options.playerCount < 2 || options.playerCount > 4) {
    throw new RangeError('a game has two to four players');
  }
  const ids = Array.from({ length: options.playerCount }, (_, i) => i);
  const bots = options.bots ?? ids.map(() => false);
  if (bots.length !== options.playerCount) throw new RangeError('one bot flag per player');
  const seating = shuffle(seedRandom(options.seed), ids);
  let random = seating.random;
  const decks = {} as Record<DeckId, DeckPiles>;
  for (const deck of Object.keys(data.decks) as DeckId[]) {
    const order = shuffle(
      random,
      data.decks[deck].map((_, index) => index),
    );
    random = order.random;
    decks[deck] = { draw: order.value, discard: [] };
  }
  const players: Player[] = ids.map((id) => ({
    id,
    cash: data.startingCash,
    position: 0,
    road: 'none',
    bot: bots[id] ?? false,
    out: false,
    kept: [],
  }));
  const properties = data.spaces.map((space) =>
    isPropertySpace(space) ? { owner: null, mortgaged: false, buildLevel: 0 } : null,
  );
  const first = players[seating.value[0] ?? 0];
  if (!first) throw new RangeError('no first player');
  return {
    random,
    decks,
    charges: [],
    result: null,
    round: 1,
    seats: seating.value,
    seatIndex: 0,
    players,
    properties,
    turn: newTurn(first),
  };
}

/**
 * Moves on to the next seat that is still in the game, starting its turn. A round ends when play
 * passes the last seat, so a player who went out is skipped without starting a round.
 */
export function startNextTurn(state: GameState): GameState {
  const count = state.seats.length;
  let index = state.seatIndex;
  let wrapped = false;
  let steps = 0;
  do {
    if (++steps > count) throw new RangeError('no player is left to take a turn');
    index += 1;
    if (index >= count) {
      index -= count;
      wrapped = true;
    }
  } while (getPlayer(state, state.seats[index] ?? 0).out);
  const nextPlayer = getPlayer(state, state.seats[index] ?? 0);
  return {
    ...state,
    seatIndex: index,
    round: wrapped ? state.round + 1 : state.round,
    turn: newTurn(nextPlayer),
  };
}

/** Puts a kept card on its deck's discard pile. */
export function discardCard(state: GameState, card: KeptCard): GameState {
  const piles = state.decks[card.deck];
  return {
    ...state,
    decks: { ...state.decks, [card.deck]: { ...piles, discard: [...piles.discard, card.index] } },
  };
}

/** Turn steps 4 and 5: an extra roll on doubles if movement did not end on a corner, otherwise step 6. */
export function finishSteps(state: GameState): GameState {
  const turn = state.turn;
  const extraRoll = turn.lastRollDoubles && turn.rolls < 2 && !turn.movementEnded;
  return {
    ...state,
    turn: { ...turn, stage: extraRoll ? { kind: 'roll', dice: 2 } : { kind: 'after' } },
  };
}

/** Business steps 2 and 6 of rule 1.2: before the first roll of a turn, or after its last roll. */
export function inBusinessStep(state: GameState): boolean {
  const stage = state.turn.stage;
  return (stage.kind === 'roll' && state.turn.rolls === 0) || stage.kind === 'after';
}

/** Returns the state with one space's property changed. */
export function patchProperty(state: GameState, space: number, patch: Partial<PropertyState>): GameState {
  const property = getProperty(state, space);
  if (!property) throw new RangeError(`space ${space} is not a property`);
  return {
    ...state,
    properties: state.properties.map((p, i) => (i === space ? { ...property, ...patch } : p)),
  };
}

export function drawDice(state: GameState, count: 1 | 2): { dice: number[]; random: RandomState } {
  const first = randomInt(state.random, 1, 6);
  if (count === 1) return { dice: [first.value], random: first.random };
  const second = randomInt(first.random, 1, 6);
  return { dice: [first.value, second.value], random: second.random };
}
