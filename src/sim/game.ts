// Plays one four-player game of bots to its end, and records what the report needs (rule 1.12 measures).
// The rules are read only through their public actions and state; nothing here changes them.
import { applyAction, createGame, rentDue, type GameState } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { saleValue } from '../rules/build.ts';
import { replacePlayer, getPlayer, getProperty } from '../rules/state.ts';
import { chooseBotAction } from './bot.ts';

export const PLAYER_COUNT = 4;
/** A game takes at most a few thousand actions; more means the rules or the bot are stuck. */
const MAX_ACTIONS = 200_000;

/** What one game leaves behind for the report. Per-space arrays are indexed by board space. */
export interface GameSummary {
  readonly seed: number;
  /** Turns played, counting each turn once when it starts (rule 1.2). */
  readonly turns: number;
  /** The round the game ended in. */
  readonly rounds: number;
  readonly endedBy: 'last-standing' | 'round-cap';
  /** Position in the seat order (0 plays first) of the winner. */
  readonly winnerSeat: number;
  /** The round in which the first player went out, or null if nobody did. */
  readonly firstOutRound: number | null;
  /** True if a game is still running after the round cap. The rules make this impossible; it is checked anyway. */
  readonly pastCap: boolean;
  /** Rent charged on each space, in tr. */
  readonly rent: readonly number[];
  /** Money spent on each space (purchase, building, redeeming) less money received (sales, mortgages), in tr. */
  readonly invested: readonly number[];
  /** True if the space had an owner at some point in the game. */
  readonly owned: readonly boolean[];
}

/** Plays the seeded game with bots in all seats. Throws if the bot picks an action the rules refuse. */
export function playGame(data: GameData, seed: number): GameSummary {
  const bots = Array.from({ length: PLAYER_COUNT }, () => true);
  let state = createGame(data, { seed, playerCount: PLAYER_COUNT, bots });
  const ledger = new Ledger(data, state);
  let actions = 0;
  while (!state.result) {
    if (++actions > MAX_ACTIONS) throw new Error(`seed ${seed}: the game did not end after ${MAX_ACTIONS} actions`);
    const action = chooseBotAction(data, state);
    const outcome = applyAction(data, state, action);
    if (!outcome.ok) throw new Error(`seed ${seed}: the bot chose ${action.type}, refused: ${outcome.error}`);
    ledger.observe(state, outcome.state);
    state = outcome.state;
  }
  const { result } = state;
  if (!result) throw new Error(`seed ${seed}: no result`);
  return {
    seed,
    turns: ledger.turns,
    rounds: state.round,
    endedBy: result.reason,
    winnerSeat: state.seats.indexOf(result.winner),
    firstOutRound: ledger.firstOutRound,
    pastCap: state.round > data.roundCap && result.reason !== 'round-cap',
    rent: ledger.rent,
    invested: ledger.invested,
    owned: ledger.owned,
  };
}

/**
 * Watches the states before and after each action and books the money. Rent is what rentDue says the
 * mover owed on landing (rule 1.4). Spending is the cash that left a player for a purchase, build or
 * redemption; receipts are the sale and mortgage values of rule 1.6 and 1.7.
 */
class Ledger {
  turns = 1;
  firstOutRound: number | null = null;
  readonly rent: number[];
  readonly invested: number[];
  readonly owned: boolean[];
  private readonly data: GameData;

  constructor(data: GameData, state: GameState) {
    this.data = data;
    this.rent = data.spaces.map(() => 0);
    this.invested = data.spaces.map(() => 0);
    this.owned = data.spaces.map((_, space) => getProperty(state, space)?.owner != null);
  }

  observe(pre: GameState, post: GameState): void {
    const { data } = this;
    if (!post.result && (post.round !== pre.round || post.seatIndex !== pre.seatIndex)) this.turns += 1;
    if (this.firstOutRound === null && post.players.some((p, i) => p.out && !pre.players[i]?.out)) {
      this.firstOutRound = post.round;
    }
    this.observeRent(pre, post);
    data.spaces.forEach((entry, space) => {
      const before = getProperty(pre, space);
      const after = getProperty(post, space);
      if (!before || !after) return;
      if (before.owner !== null || after.owner !== null) this.owned[space] = true;
      if (before.owner === null && after.owner !== null) {
        // Bought, or won at auction: the buyer's cash fell by the price paid.
        this.spend(space, cashDrop(pre, post, after.owner));
      }
      if (before.owner !== null && before.owner === after.owner) {
        const owner = after.owner;
        if (after.buildLevel > before.buildLevel) this.spend(space, cashDrop(pre, post, owner));
        // Redeemed by its owner. A property the bank takes back in a bankruptcy is not a redemption.
        if (before.mortgaged && !after.mortgaged) this.spend(space, cashDrop(pre, post, owner));
      }
      if (entry.kind === 'street' && after.buildLevel < before.buildLevel) {
        for (let level = after.buildLevel + 1; level <= before.buildLevel; level++) {
          this.spend(space, -saleValue(data, entry, level));
        }
      }
      if (!before.mortgaged && after.mortgaged && (entry.kind === 'street' || entry.kind === 'station' || entry.kind === 'market')) {
        this.spend(space, -entry.mortgage);
      }
    });
  }

  private spend(space: number, amount: number): void {
    this.invested[space] = (this.invested[space] ?? 0) + amount;
  }

  /** The player who moved, if they now stand on a different space and are still in the game. */
  private observeRent(pre: GameState, post: GameState): void {
    const mover = pre.turn.player;
    const before = getPlayer(pre, mover);
    const after = getPlayer(post, mover);
    if (after.position === before.position || after.out) return;
    const space = after.position;
    // Market rent reads the visitor's cash at the moment of landing. The cash after the action is that
    // amount less the rent just paid, so add the rent back in once to get the figure the rules used.
    const provisional = rentDue(this.data, post, mover, space);
    const atLanding = replacePlayer(post, { ...after, cash: after.cash + provisional });
    const amount = rentDue(this.data, atLanding, mover, space);
    this.rent[space] = (this.rent[space] ?? 0) + amount;
  }
}

function cashDrop(pre: GameState, post: GameState, id: number): number {
  return getPlayer(pre, id).cash - getPlayer(post, id).cash;
}
