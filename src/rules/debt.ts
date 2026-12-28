// Debt and going out (rule 1.11). A payment the cash cannot cover waits as a charge: the debtor sells
// and mortgages, or uses automatic liquidation, and the charge is paid as soon as it is covered.
// If selling and mortgaging everything would not cover it, the debtor is out at once.
import type { GameData, Space } from './game-data.ts';
import { completeSteps } from './advance.ts';
import { saleValue, sellFor } from './build.ts';
import { cityStreets } from './city.ts';
import { keptWithBenefit, useKept } from './cards.ts';
import { mortgageFor } from './mortgage.ts';
import { payBank, transfer } from './money.ts';
import { priceAt } from './property.ts';
import {
  discardCard,
  fail,
  getPlayer,
  getProperty,
  ok,
  type Charge,
  type GameState,
  type Outcome,
  type PlayerId,
} from './state.ts';

/** The player who must pay now, or null when no payment is owed. */
export function debtorOf(state: GameState): PlayerId | null {
  return state.charges[0]?.from ?? null;
}

/** The mortgage value of a property space; null for anything else. */
function mortgageValueOf(space: Space): number | null {
  return space.kind === 'street' || space.kind === 'station' || space.kind === 'market' ? space.mortgage : null;
}

/** Cash plus what selling every building and mortgaging every property would bring in. */
export function raisable(data: GameData, state: GameState, id: PlayerId): number {
  let total = getPlayer(state, id).cash;
  data.spaces.forEach((entry, index) => {
    const property = getProperty(state, index);
    if (!property || property.owner !== id) return;
    if (entry.kind === 'street') {
      for (let level = 1; level <= property.buildLevel; level++) total += saleValue(data, entry, level);
    }
    const mortgage = mortgageValueOf(entry);
    if (mortgage !== null && !property.mortgaged) total += mortgage;
  });
  return total;
}

function pay(state: GameState, charge: Charge): GameState {
  return charge.to === 'bank'
    ? payBank(state, charge.from, charge.amount)
    : transfer(state, charge.from, charge.to, charge.amount);
}

function dropFirstCharge(state: GameState): GameState {
  return { ...state, charges: state.charges.slice(1) };
}

/** Rule 1.11 item 3: the player is out. Buildings go to the bank at half cost; the first creditor takes the rest. */
function goOut(data: GameData, state: GameState, id: PlayerId): GameState {
  const creditor = state.charges[0]?.to ?? 'bank';
  const leaving = getPlayer(state, id);
  let base = state;
  let proceeds = 0;
  data.spaces.forEach((entry, index) => {
    const property = getProperty(state, index);
    if (!property || property.owner !== id || entry.kind !== 'street') return;
    for (let level = 1; level <= property.buildLevel; level++) proceeds += saleValue(data, entry, level);
  });
  for (const card of leaving.kept) base = discardCard(base, card);

  const properties = state.properties.map((property) => {
    if (!property || property.owner !== id) return property;
    return creditor === 'bank'
      ? { owner: null, mortgaged: false, buildLevel: 0 }
      : { ...property, owner: creditor, buildLevel: 0 };
  });
  const cash = leaving.cash + proceeds;
  const players = state.players.map((player) => {
    if (player.id === id) return { ...player, cash: 0, out: true, kept: [], road: 'none' as const };
    if (creditor !== 'bank' && player.id === creditor) return { ...player, cash: player.cash + cash };
    return player;
  });
  // Payments owed to the player who left now go to the bank; the player's own debts are dropped.
  const charges = base.charges
    .filter((charge) => charge.from !== id)
    .map((charge) => (charge.to === id ? { ...charge, to: 'bank' as const } : charge));
  const next: GameState = { ...base, players, properties, charges };

  const left = players.filter((player) => !player.out);
  const [only] = left;
  return left.length === 1 && only ? { ...next, result: { winner: only.id, reason: 'last-standing' } } : next;
}

/**
 * Pays the charges in order while the debtor can afford them. Stops at the first charge the debtor
 * must still raise money for (the state then stays in debt). Otherwise finishes the landing step.
 */
export function settleCharges(data: GameData, state: GameState): GameState {
  let current = state;
  while (current.charges.length > 0 && !current.result) {
    const charge = current.charges[0];
    if (!charge) break;
    const payer = getPlayer(current, charge.from);
    if (payer.cash >= charge.amount) {
      current = dropFirstCharge(pay(current, charge));
    } else if (raisable(data, current, charge.from) >= charge.amount) {
      return current;
    } else if (charge.kind === 'rent' && keptWithBenefit(data, current, charge.from, 'cancelRentOwed')) {
      return current; // the debtor may cancel this rent with a kept card (useRentCard)
    } else {
      current = goOut(data, current, charge.from);
    }
  }
  return current.result ? current : completeSteps(data, current);
}

/** Debt: sells one level for the debtor (rule 1.11 item 1), then pays whatever is now covered. */
export function raiseBySale(data: GameData, state: GameState, space: number): Outcome {
  const id = debtorOf(state);
  if (id === null) return fail('there is no debt');
  const sold = sellFor(data, state, id, space);
  return sold.ok ? ok(settleCharges(data, sold.state)) : sold;
}

/** Debt: mortgages one property for the debtor (rule 1.11 item 1), then pays whatever is now covered. */
export function raiseByMortgage(data: GameData, state: GameState, space: number): Outcome {
  const id = debtorOf(state);
  if (id === null) return fail('there is no debt');
  const mortgaged = mortgageFor(data, state, id, space);
  return mortgaged.ok ? ok(settleCharges(data, mortgaged.state)) : mortgaged;
}

function ownedSpaces(data: GameData, state: GameState, id: PlayerId): number[] {
  return data.spaces.flatMap((_, index) => {
    const property = getProperty(state, index);
    return property && property.owner === id ? [index] : [];
  });
}

function groupOf(data: GameData, index: number): string {
  const entry = data.spaces[index];
  return entry?.kind === 'street' ? entry.group : '';
}

function cityPrice(data: GameData, group: string): number {
  return cityStreets(data, group).reduce((sum, index) => sum + (priceAt(data, index) ?? 0), 0);
}

/** Streets with buildings, from the cheapest city up; in a city the tallest street first. */
function sellOrder(data: GameData, state: GameState, id: PlayerId): number[] {
  const levelOf = (index: number) => getProperty(state, index)?.buildLevel ?? 0;
  return ownedSpaces(data, state, id)
    .filter((index) => levelOf(index) > 0)
    .sort(
      (a, b) =>
        cityPrice(data, groupOf(data, a)) - cityPrice(data, groupOf(data, b)) ||
        levelOf(b) - levelOf(a) ||
        a - b,
    );
}

/** Unmortgaged properties, from the cheapest up. */
function mortgageOrder(data: GameData, state: GameState, id: PlayerId): number[] {
  return ownedSpaces(data, state, id)
    .filter((index) => !getProperty(state, index)?.mortgaged)
    .sort((a, b) => (priceAt(data, a) ?? 0) - (priceAt(data, b) ?? 0) || a - b);
}

/** Applies the first candidate the rules accept, if any. */
function firstAccepted(candidates: readonly number[], attempt: (space: number) => Outcome): GameState | null {
  for (const space of candidates) {
    const outcome = attempt(space);
    if (outcome.ok) return outcome.state;
  }
  return null;
}

/**
 * Automatic liquidation (rule 1.11 item 5): sells building levels from the cheapest city up, then
 * mortgages from the cheapest property up, stopping as soon as the debt is covered.
 */
export function autoLiquidate(data: GameData, state: GameState): Outcome {
  const id = debtorOf(state);
  if (id === null) return fail('there is no debt');
  const amount = state.charges[0]?.amount ?? 0;
  let current = state;
  while (getPlayer(current, id).cash < amount) {
    const sold = firstAccepted(sellOrder(data, current, id), (space) => sellFor(data, current, id, space));
    if (!sold) break;
    current = sold;
  }
  while (getPlayer(current, id).cash < amount) {
    const mortgaged = firstAccepted(mortgageOrder(data, current, id), (space) =>
      mortgageFor(data, current, id, space),
    );
    if (!mortgaged) break;
    current = mortgaged;
  }
  if (getPlayer(current, id).cash < amount) return fail('even selling and mortgaging everything would not cover this');
  return ok(settleCharges(data, current));
}

/** Debt: cancels the rent owed, with a kept "Khách quen" card (rule 3.5). */
export function useRentCard(data: GameData, state: GameState): Outcome {
  const id = debtorOf(state);
  const charge = state.charges[0];
  if (id === null || !charge) return fail('there is no debt');
  if (charge.kind !== 'rent') return fail('only a rent can be cancelled');
  const card = keptWithBenefit(data, state, id, 'cancelRentOwed');
  if (!card) return fail('you hold no card that cancels a rent');
  return ok(settleCharges(data, dropFirstCharge(useKept(state, id, card))));
}
