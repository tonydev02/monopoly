// What the table shows, and the events that change it. Pure data, no Three.js and no rules, so tests can compare
// the table with the rules state. The rules module emits no events: src/demo/events.ts derives them from states.
import type { PlayerId } from '../rules/state.ts';

export interface BoardView {
  /** The space of each seat's token, or null when no token is shown for that seat (out of the game). */
  readonly tokens: readonly (number | null)[];
  /** The build level of each space: 0 for an empty lot, and for spaces that cannot hold buildings. */
  readonly levels: readonly number[];
  /** The dice showing after the last roll, or null before any roll. */
  readonly dice: readonly number[] | null;
  readonly round: number;
  readonly tet: boolean;
  /** The owner (seat) of each space: null for no owner, and for spaces that cannot be owned. */
  readonly owners: readonly (PlayerId | null)[];
  /** Whether each space is mortgaged (false for spaces that cannot be owned). */
  readonly mortgaged: readonly boolean[];
  /** The space the last move ended on, with the seat that moved there; null before any move, and after a new roll. */
  readonly landed: { readonly space: number; readonly seat: PlayerId } | null;
}

export type BoardEvent =
  /** A roll: the dice are the rules' result for the seat that rolled. */
  | { readonly kind: 'roll'; readonly seat: PlayerId; readonly dice: readonly number[] }
  /** A token walks the spaces in `path` in order; the last one is where it stops. */
  | { readonly kind: 'move'; readonly seat: PlayerId; readonly path: readonly number[] }
  /** A space's build level changed (up when built, down when sold or taken in a bankruptcy). */
  | { readonly kind: 'build'; readonly space: number; readonly level: number }
  /** A space's owner or mortgage changed (bought, auctioned, traded, mortgaged, redeemed or taken in a bankruptcy). */
  | { readonly kind: 'owner'; readonly space: number; readonly owner: PlayerId | null; readonly mortgaged: boolean }
  /** A player went out of the game: their token leaves the board. */
  | { readonly kind: 'out'; readonly seat: PlayerId }
  | { readonly kind: 'round'; readonly round: number; readonly tet: boolean }
  | { readonly kind: 'end'; readonly winner: PlayerId }
