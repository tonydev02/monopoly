// What the player may do now, read from the rules. Each candidate action is tried with applyAction, which is a pure
// function: the state is not changed. A control is enabled only when its action is legal here. The one number the
// screen works out itself is the minimum bid, from the auction settings in the data file (the rules check it again).
import { applyAction, type Action, type GameState, type RoadChoice } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { priceAt } from '../rules/property.ts';
import { inBusinessStep } from '../rules/state.ts';

export interface Moves {
  readonly roll: boolean;
  readonly endTurn: boolean;
  readonly buy: boolean;
  readonly decline: boolean;
  readonly bidMinimum: number;
  readonly passBid: boolean;
  readonly road: readonly RoadChoice[];
  readonly ride: readonly number[];
  readonly stay: boolean;
  readonly choose: readonly number[];
  readonly build: readonly number[];
  readonly sell: readonly number[];
  readonly mortgage: readonly number[];
  readonly redeem: readonly number[];
  readonly trade: boolean;
  readonly autoLiquidate: boolean;
  readonly rentCard: boolean;
  readonly accept: boolean;
  readonly refuse: boolean;
}

const ROAD_CHOICES: readonly RoadChoice[] = ['xe-om', 'lose-roll', 'tunnel', 'take-pass', 'use-card'];

/** True when the rules accept the action in this state. */
export function allowed(data: GameData, state: GameState, action: Action): boolean {
  return applyAction(data, state, action).ok;
}

/** The lowest bid the auction accepts next (rule 1.3), or 0 when no auction is running. */
export function bidMinimum(data: GameData, state: GameState): number {
  const stage = state.turn.stage;
  if (stage.kind !== 'auction') return 0;
  const auction = stage.auction;
  if (auction.high) return auction.high.amount + data.auction.minimumRaise;
  return Math.ceil(((priceAt(data, auction.space) ?? 0) * data.auction.openingBidPercent) / 100);
}

export function legalMoves(data: GameData, state: GameState): Moves {
  const spaces = data.spaces.map((_, index) => index);
  const can = (action: Action) => allowed(data, state, action);
  const spacesWhere = (make: (space: number) => Action) => spaces.filter((space) => can(make(space)));
  // Trades are proposed in business steps only; the proposal itself is checked when it is sent (see trade dialog).
  const trade =
    !state.result &&
    state.charges.length === 0 &&
    inBusinessStep(state) &&
    state.turn.proposals < data.tradeProposalsPerTurn &&
    state.players.some((player) => player.id !== state.turn.player && !player.out);
  return {
    roll: can({ type: 'roll' }),
    endTurn: can({ type: 'endTurn' }),
    buy: can({ type: 'buy' }),
    decline: can({ type: 'decline' }),
    bidMinimum: bidMinimum(data, state),
    passBid: can({ type: 'passBid' }),
    road: ROAD_CHOICES.filter((choice) => can({ type: 'road', choice })),
    ride: spacesWhere((space) => ({ type: 'ride', space })),
    stay: can({ type: 'stay' }),
    choose: spacesWhere((space) => ({ type: 'chooseSpace', space })),
    build: spacesWhere((space) => ({ type: 'build', space })),
    sell: spacesWhere((space) => ({ type: 'sell', space })),
    mortgage: spacesWhere((space) => ({ type: 'mortgage', space })),
    redeem: spacesWhere((space) => ({ type: 'redeem', space })),
    trade,
    autoLiquidate: can({ type: 'autoLiquidate' }),
    rentCard: can({ type: 'useRentCard' }),
    accept: can({ type: 'answerTrade', accept: true }),
    refuse: can({ type: 'answerTrade', accept: false }),
  };
}
