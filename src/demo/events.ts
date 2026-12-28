// Turns rules states into board events. The rules module emits no events: it returns each new state. So this
// module compares the state before an action with the state after it, and says what changed. Dice come from the
// rules' own dice draw (drawDice), which is the same draw the roll action makes, so they are the rules' result.
import { isTetRound, type Action, type GameState } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { drawDice } from '../rules/state.ts';
import type { BoardEvent, BoardView } from '../render/view.ts';

/** The board as a view, with no dice shown yet. */
export function viewOf(data: GameData, state: GameState): BoardView {
  return {
    tokens: state.players.map((player) => (player.out ? null : player.position)),
    levels: data.spaces.map((_space, index) => state.properties[index]?.buildLevel ?? 0),
    dice: null,
    round: state.round,
    tet: isTetRound(data, state.round),
    owners: data.spaces.map((_space, index) => state.properties[index]?.owner ?? null),
    mortgaged: data.spaces.map((_space, index) => state.properties[index]?.mortgaged ?? false),
    landed: null,
  };
}

/** The spaces a token passes going forward from `from` to `to`, the last one included. Empty when it does not move. */
export function forwardPath(size: number, from: number, to: number): number[] {
  const path: number[] = [];
  if (from === to) return path;
  for (let space = (from + 1) % size; ; space = (space + 1) % size) {
    path.push(space);
    if (space === to || path.length > size) break;
  }
  return path;
}

/** What one action changed, in the order the table should show it: dice, moves, buildings, leavers, round, end. */
export function eventsBetween(data: GameData, before: GameState, after: GameState, action: Action): BoardEvent[] {
  const events: BoardEvent[] = [];
  if (action.type === 'roll' && before.turn.stage.kind === 'roll') {
    const drawn = drawDice(before, before.turn.stage.dice);
    events.push({ kind: 'roll', seat: before.turn.player, dice: drawn.dice });
  }
  before.players.forEach((player, seat) => {
    const next = after.players[seat];
    if (!next || next.position === player.position) return;
    events.push({ kind: 'move', seat, path: forwardPath(data.spaces.length, player.position, next.position) });
  });
  before.properties.forEach((property, space) => {
    const next = after.properties[space];
    if (!property || !next || next.buildLevel === property.buildLevel) return;
    events.push({ kind: 'build', space, level: next.buildLevel });
  });
  before.properties.forEach((property, space) => {
    const next = after.properties[space];
    if (!property || !next) return;
    if (next.owner === property.owner && next.mortgaged === property.mortgaged) return;
    events.push({ kind: 'owner', space, owner: next.owner, mortgaged: next.mortgaged });
  });
  before.players.forEach((player, seat) => {
    if (!player.out && after.players[seat]?.out) events.push({ kind: 'out', seat });
  });
  if (after.round !== before.round) events.push({ kind: 'round', round: after.round, tet: isTetRound(data, after.round) });
  if (!before.result && after.result) events.push({ kind: 'end', winner: after.result.winner });
  return events;
}

/** The view after one event, without any drawing. Used to keep a view in step with the events. */
export function applyEvent(view: BoardView, event: BoardEvent): BoardView {
  switch (event.kind) {
    case 'roll':
      return { ...view, dice: [...event.dice], landed: null };
    case 'move': {
      const tokens = [...view.tokens];
      const last = event.path[event.path.length - 1];
      tokens[event.seat] = last ?? tokens[event.seat] ?? null;
      return { ...view, tokens, landed: last === undefined ? view.landed : { space: last, seat: event.seat } };
    }
    case 'build': {
      const levels = [...view.levels];
      levels[event.space] = event.level;
      return { ...view, levels };
    }
    case 'owner': {
      const owners = [...view.owners];
      const mortgaged = [...view.mortgaged];
      owners[event.space] = event.owner;
      mortgaged[event.space] = event.mortgaged;
      return { ...view, owners, mortgaged };
    }
    case 'out': {
      const tokens = [...view.tokens];
      tokens[event.seat] = null;
      return { ...view, tokens };
    }
    case 'round':
      return { ...view, round: event.round, tet: event.tet };
    case 'end':
      return view;
  }
}
