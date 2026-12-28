// The turn engine: turn steps 1 to 6 (rule 1.2), applied as pure actions over the game state.
import type { GameData } from './game-data.ts';
import { advanceTurn } from './advance.ts';
import { bid, buy, decline, passBid } from './buying.ts';
import { build, sell } from './build.ts';
import { keptWithBenefit, moveForward, useKept } from './cards.ts';
import { answerTrade, propose } from './trade.ts';
import { ride, rideOffered, stay } from './train.ts';
import { autoLiquidate, raiseByMortgage, raiseBySale, settleCharges, useRentCard } from './debt.ts';
import { addCharge, adjustCash } from './money.ts';
import { mortgage, redeem } from './mortgage.ts';
import { landOn } from './landing.ts';
import {
  drawDice,
  fail,
  getPlayer,
  ok,
  replacePlayer,
  type GameState,
  type Outcome,
  type Stage,
  type Trade,
} from './state.ts';

export type RoadChoice = 'xe-om' | 'lose-roll' | 'tunnel' | 'take-pass' | 'use-card';

export type Action =
  | { readonly type: 'road'; readonly choice: RoadChoice }
  | { readonly type: 'roll' }
  | { readonly type: 'buy' }
  | { readonly type: 'decline' }
  | { readonly type: 'bid'; readonly amount: number }
  | { readonly type: 'passBid' }
  | { readonly type: 'build'; readonly space: number }
  | { readonly type: 'sell'; readonly space: number }
  | { readonly type: 'mortgage'; readonly space: number }
  | { readonly type: 'redeem'; readonly space: number }
  | { readonly type: 'autoLiquidate' }
  | { readonly type: 'useRentCard' }
  | { readonly type: 'propose'; readonly trade: Trade }
  | { readonly type: 'answerTrade'; readonly accept: boolean }
  | { readonly type: 'ride'; readonly space: number }
  | { readonly type: 'stay' }
  | { readonly type: 'chooseSpace'; readonly space: number }
  | { readonly type: 'endTurn' };

/** While a payment is owed, the debtor may only raise money (rule 1.11). */
const DEBT_ACTIONS: readonly Action['type'][] = ['sell', 'mortgage', 'autoLiquidate', 'useRentCard'];

/** Vé máy bay: the player lands on the space chosen (rule 3.6). */
function chooseSpace(data: GameData, state: GameState, space: number): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'choose') return fail('there is no space to choose');
  if (!Number.isInteger(space) || space < 0 || space >= data.spaces.length) return fail('no such space');
  if (space === getPlayer(state, state.turn.player).position) return fail('choose a space other than the one you are on');
  const resolving = withStage(state, { kind: 'resolving', next: null });
  return ok(settleCharges(data, moveForward(data, resolving, space, stage.collectSalary, (s, to) => landOn(data, s, to))));
}

function clearRoad(state: GameState): GameState {
  const id = state.turn.player;
  return replacePlayer(state, { ...getPlayer(state, id), road: 'none' });
}

function withStage(state: GameState, stage: Stage): GameState {
  return { ...state, turn: { ...state.turn, stage } };
}

/** Turn step 1: settle Kẹt Xe or Đèo Hải Vân. Paying the fee can put the player into debt. */
function settleRoad(data: GameData, state: GameState, choice: RoadChoice): Outcome {
  if (state.turn.stage.kind !== 'road') return fail('there is no road trouble to settle');
  const id = state.turn.player;
  const road = getPlayer(state, id).road;
  const offeredHere: readonly RoadChoice[] =
    road === 'jam' ? ['xe-om', 'lose-roll'] : road === 'pass' ? ['tunnel', 'take-pass'] : [];
  const card = keptWithBenefit(data, state, id, 'cancelRoadDelay');
  const offered = card ? [...offeredHere, 'use-card' as const] : offeredHere;
  if (!offered.includes(choice)) return fail('that choice is not offered for this road trouble');
  if (choice === 'use-card') {
    // Xe ôm quen: cancel the delay without paying, and roll normally (rule 3.5).
    if (!card) return fail('you hold no card that cancels a road delay');
    return ok(withStage(clearRoad(useKept(state, id, card)), { kind: 'roll', dice: 2 }));
  }
  const rollNext: Stage = { kind: 'resolving', next: { kind: 'roll', dice: 2 } };
  switch (choice) {
    case 'xe-om':
    case 'tunnel': {
      const amount = choice === 'xe-om' ? data.trafficJamReleaseFee : data.passTunnelFee;
      const charged = addCharge(withStage(clearRoad(state), rollNext), {
        from: id,
        to: 'bank',
        amount,
        kind: 'other',
      });
      return ok(settleCharges(data, charged));
    }
    case 'take-pass':
      return ok(withStage(clearRoad(state), { kind: 'roll', dice: 1 }));
    case 'lose-roll':
      return ok(withStage(clearRoad(state), { kind: 'after' }));
  }
}

/** Turn steps 3 and 4 with dice already drawn: move, pay salary if passing Khởi Hành, resolve the space. */
export function playDice(data: GameData, state: GameState, dice: readonly number[]): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'roll') return fail('not time to roll');
  if (dice.length !== stage.dice || dice.some((d) => !Number.isInteger(d) || d < 1 || d > 6)) {
    return fail('wrong dice for this roll');
  }
  const id = state.turn.player;
  const start = getPlayer(state, id).position;
  const steps = dice.reduce((sum, d) => sum + d, 0);
  const size = data.spaces.length;
  const to = (start + steps) % size;

  let next = start + steps >= size ? adjustCash(state, id, data.salary) : state;
  next = replacePlayer(next, { ...getPlayer(next, id), position: to });
  const doubles = dice.length === 2 && dice[0] === dice[1];
  next = { ...next, turn: { ...next.turn, rolls: next.turn.rolls + 1, lastRollDoubles: doubles } };

  next = landOn(data, withStage(next, { kind: 'resolving', next: null }), to);
  if (rideOffered(data, next, to)) return ok(withStage(next, { kind: 'ride' }));
  return ok(settleCharges(data, next));
}

/** The roll action: draws the dice from the seeded source, then plays them. */
function rollDice(data: GameData, state: GameState): Outcome {
  const stage = state.turn.stage;
  if (stage.kind !== 'roll') return fail('not time to roll');
  const drawn = drawDice(state, stage.dice);
  return playDice(data, { ...state, random: drawn.random }, drawn.dice);
}

/** Turn step 6 ends the turn. */
function endTurn(data: GameData, state: GameState): Outcome {
  if (state.turn.stage.kind !== 'after') return fail('cannot end the turn yet');
  return ok(advanceTurn(data, state));
}

export function applyAction(data: GameData, state: GameState, action: Action): Outcome {
  if (state.result) return fail('the game is over');
  const inDebt = state.charges.length > 0;
  if (inDebt && !DEBT_ACTIONS.includes(action.type)) {
    return fail('pay the debt first: sell, mortgage or liquidate');
  }
  switch (action.type) {
    case 'road':
      return settleRoad(data, state, action.choice);
    case 'roll':
      return rollDice(data, state);
    case 'buy':
      return buy(data, state);
    case 'decline':
      return decline(state);
    case 'bid':
      return bid(data, state, action.amount);
    case 'passBid':
      return passBid(state);
    case 'build':
      return build(data, state, action.space);
    case 'sell': {
      if (inDebt) return raiseBySale(data, state, action.space);
      const sold = sell(data, state, action.space);
      if (!sold.ok || state.turn.stage.kind !== 'sellLevel') return sold;
      // Giải tỏa mặt bằng: one level sold completes the card.
      return ok(settleCharges(data, withStage(sold.state, { kind: 'resolving', next: null })));
    }
    case 'mortgage':
      return inDebt ? raiseByMortgage(data, state, action.space) : mortgage(data, state, action.space);
    case 'redeem':
      return redeem(data, state, action.space);
    case 'autoLiquidate':
      return autoLiquidate(data, state);
    case 'useRentCard':
      return useRentCard(data, state);
    case 'chooseSpace':
      return chooseSpace(data, state, action.space);
    case 'propose':
      return propose(data, state, action.trade);
    case 'answerTrade':
      return answerTrade(data, state, action.accept);
    case 'ride':
      return ride(data, state, action.space);
    case 'stay':
      return stay(data, state);
    case 'endTurn':
      return endTurn(data, state);
  }
}
