// The two card decks (rule 1.10 items 3 and 4). A player who lands on a deck space draws the top card,
// does what it says at once, then discards it unless it says Keep. An empty deck is reshuffled from its
// discard pile (rule 1.1 item 4). Moves take a `land` function, so this module does not import landing.ts.
import type { Card, DeckId, GameData, GroupId, KeepBenefit } from './game-data.ts';
import { addCharge, adjustCash } from './money.ts';
import { countOwnedBy } from './owned.ts';
import { shuffle } from './random.ts';
import {
  discardCard,
  getPlayer,
  getProperty,
  replacePlayer,
  type GameState,
  type KeptCard,
  type PlayerId,
  type Stage,
} from './state.ts';

/** Lands the turn player on `space` and resolves it (rule 1.2 step 4). */
export type Land = (state: GameState, space: number) => GameState;

function withStage(state: GameState, stage: Stage): GameState {
  return { ...state, turn: { ...state.turn, stage } };
}

/** The players still in the game, the turn player first, then in play order. */
function playersFromTurn(state: GameState): PlayerId[] {
  const start = state.seats.indexOf(state.turn.player);
  const order = state.seats.map((_, k) => state.seats[(start + k) % state.seats.length] ?? 0);
  return order.filter((id) => !getPlayer(state, id).out);
}

/** Moves the turn player clockwise to `to`, collecting salary when the way passes Khởi Hành, then lands. */
export function moveForward(data: GameData, state: GameState, to: number, collectSalary: boolean, land: Land): GameState {
  const id = state.turn.player;
  const from = getPlayer(state, id).position;
  const size = data.spaces.length;
  const distance = (to - from + size) % size;
  const passes = distance > 0 && from + distance >= size;
  const paid = collectSalary && passes ? adjustCash(state, id, data.salary) : state;
  const moved = replacePlayer(paid, { ...getPlayer(paid, id), position: to });
  return land(moved, to);
}

/** The next station clockwise from `from` (not `from` itself). */
function nextStation(data: GameData, from: number): number {
  for (let step = 1; step <= data.spaces.length; step++) {
    const index = (from + step) % data.spaces.length;
    if (data.spaces[index]?.kind === 'station') return index;
  }
  return from;
}

/** Each street the player owns, with its group and build level. */
function streetLevels(data: GameData, state: GameState, owner: PlayerId): { group: GroupId; level: number }[] {
  return data.spaces.flatMap((entry, index) => {
    const property = getProperty(state, index);
    if (entry.kind !== 'street' || !property || property.owner !== owner) return [];
    return [{ group: entry.group, level: property.buildLevel }];
  });
}

/** A kept card of `owner` with this benefit, if they hold one. */
export function keptWithBenefit(data: GameData, state: GameState, owner: PlayerId, benefit: KeepBenefit): KeptCard | null {
  for (const card of getPlayer(state, owner).kept) {
    const effect = data.decks[card.deck][card.index]?.effect;
    if (effect?.kind === 'keep' && effect.benefit === benefit) return card;
  }
  return null;
}

/** Uses a kept card: it leaves the player's hand and goes to its deck's discard pile. */
export function useKept(state: GameState, owner: PlayerId, card: KeptCard): GameState {
  const player = getPlayer(state, owner);
  const kept = player.kept.filter((k) => !(k.deck === card.deck && k.index === card.index));
  return discardCard(replacePlayer(state, { ...player, kept }), card);
}

function applyCard(data: GameData, state: GameState, card: Card, land: Land): GameState {
  const id = state.turn.player;
  const effect = card.effect;
  switch (effect.kind) {
    case 'collect':
      return adjustCash(state, id, effect.amount);
    case 'collectFromOthers':
      return playersFromTurn(state)
        .filter((player) => player !== id)
        .reduce((current, player) => addCharge(current, { from: player, to: id, amount: effect.amount, kind: 'other' }), state);
    case 'pay':
      return addCharge(state, { from: id, to: 'bank', amount: effect.amount, kind: 'other' });
    case 'payPerBuildLevel': {
      const levels = countOwnedBy(data, state, id).levels;
      const amount = Math.min(effect.max, levels * effect.amount);
      return amount > 0 ? addCharge(state, { from: id, to: 'bank', amount, kind: 'other' }) : state;
    }
    case 'moveTo':
      return moveForward(data, state, effect.space, effect.collectSalary, land);
    case 'moveToNextStation':
      return moveForward(data, state, nextStation(data, getPlayer(state, id).position), effect.collectSalary, land);
    case 'moveToChosenSpace':
      return withStage(state, { kind: 'choose', collectSalary: effect.collectSalary });
    case 'collectPerProperty':
      return adjustCash(state, id, effect.amount * countOwnedBy(data, state, id).count);
    case 'everyPlayerPaysPerBuildLevel':
      return playersFromTurn(state).reduce((current, player) => {
        const levels = streetLevels(data, current, player)
          .filter((street) => effect.groups.includes(street.group))
          .reduce((sum, street) => sum + street.level, 0);
        return levels > 0 ? addCharge(current, { from: player, to: 'bank', amount: levels * effect.amount, kind: 'other' }) : current;
      }, state);
    case 'everyPlayerPaysPerStreetAtLevel':
      return playersFromTurn(state).reduce((current, player) => {
        const count = streetLevels(data, current, player).filter((street) => street.level === effect.level).length;
        return count > 0 ? addCharge(current, { from: player, to: 'bank', amount: count * effect.amount, kind: 'other' }) : current;
      }, state);
    case 'sellOneLevel':
      return streetLevels(data, state, id).some((street) => street.level > 0) ? withStage(state, { kind: 'sellLevel' }) : state;
    case 'keep':
      return state;
  }
}

/** Draws the top card of `deck` for the turn player, does what it says, then discards it unless it is kept. */
export function drawAndApply(data: GameData, state: GameState, deck: DeckId, land: Land): GameState {
  let current = state;
  if (current.decks[deck].draw.length === 0) {
    const pile = current.decks[deck].discard;
    if (pile.length === 0) return current;
    const reshuffled = shuffle(current.random, pile);
    current = {
      ...current,
      random: reshuffled.random,
      decks: { ...current.decks, [deck]: { draw: reshuffled.value, discard: [] } },
    };
  }
  const piles = current.decks[deck];
  const index = piles.draw[0];
  const card = index === undefined ? undefined : data.decks[deck][index];
  if (index === undefined || !card) return current;
  const drawn = { ...current, decks: { ...current.decks, [deck]: { draw: piles.draw.slice(1), discard: piles.discard } } };
  const applied = applyCard(data, drawn, card, land);
  if (card.effect.kind !== 'keep') return discardCard(applied, { deck, index });
  const id = applied.turn.player;
  const player = getPlayer(applied, id);
  return replacePlayer(applied, { ...player, kept: [...player.kept, { deck, index }] });
}
