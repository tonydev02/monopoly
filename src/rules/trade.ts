// Trading (rule 1.8 items 1 to 3). One proposal goes to one other player, who accepts or refuses at once;
// there is no counter-offer. A player in debt may not trade (rule 1.11 item 1, enforced in turn.ts).
import type { GameData } from './game-data.ts';
import { cityStreets } from './city.ts';
import { adjustCash } from './money.ts';
import {
  fail,
  getPlayer,
  getProperty,
  inBusinessStep,
  ok,
  patchProperty,
  type GameState,
  type Offer,
  type Outcome,
  type PlayerId,
  type Trade,
} from './state.ts';

/** Why `owner` cannot make this offer, or null when it can. */
function offerProblem(data: GameData, state: GameState, owner: PlayerId, offer: Offer): string | null {
  if (!Number.isInteger(offer.cash) || offer.cash < 0) return 'cash in a trade is a whole number, not less than zero';
  if (offer.cash > getPlayer(state, owner).cash) return 'not enough cash for this trade';
  if (new Set(offer.spaces).size !== offer.spaces.length) return 'a property is in the trade twice';
  for (const space of offer.spaces) {
    const entry = data.spaces[space];
    const property = getProperty(state, space);
    if (!entry || !property || property.owner !== owner) return 'a trade offers only properties their owner holds';
    if (entry.kind === 'street') {
      const tall = cityStreets(data, entry.group).some((index) => (getProperty(state, index)?.buildLevel ?? 0) > 1);
      if (tall) return 'a street changes hands only if no street of its city is above level 1';
    }
  }
  return null;
}

/** Action: propose a trade to another player (rule 1.8 item 1). */
export function propose(data: GameData, state: GameState, trade: Trade): Outcome {
  if (!inBusinessStep(state)) return fail('trades are proposed only in business steps');
  if (state.turn.proposals >= data.tradeProposalsPerTurn) {
    return fail(`at most ${data.tradeProposalsPerTurn} trade proposals per turn`);
  }
  const other = state.players[trade.to];
  if (trade.to === state.turn.player || !other || other.out) {
    return fail('propose a trade to another player still in the game');
  }
  const empty = trade.give.spaces.length + trade.get.spaces.length + trade.give.cash + trade.get.cash === 0;
  if (empty) return fail('a trade must include something');
  const problem =
    offerProblem(data, state, state.turn.player, trade.give) ?? offerProblem(data, state, trade.to, trade.get);
  if (problem) return fail(problem);
  return ok({
    ...state,
    turn: {
      ...state.turn,
      proposals: state.turn.proposals + 1,
      stage: { kind: 'trade', trade, back: state.turn.stage },
    },
  });
}

/** Action: the other player accepts or refuses the proposal. Either way the turn returns to its business step. */
export function answerTrade(data: GameData, state: GameState, accept: boolean): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'trade') return fail('there is no trade to answer');
  const back = { ...state, turn: { ...state.turn, stage: stage.back } };
  if (!accept) return ok(back);
  const { trade } = stage;
  const me = state.turn.player;
  const problem = offerProblem(data, state, me, trade.give) ?? offerProblem(data, state, trade.to, trade.get);
  if (problem) return fail(problem);
  let next = back;
  for (const space of trade.give.spaces) next = patchProperty(next, space, { owner: trade.to });
  for (const space of trade.get.spaces) next = patchProperty(next, space, { owner: me });
  next = adjustCash(next, me, trade.get.cash - trade.give.cash);
  return ok(adjustCash(next, trade.to, trade.give.cash - trade.get.cash));
}
