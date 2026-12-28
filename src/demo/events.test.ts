import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial } from 'three';
import { applyAction, isTetRound, type GameState } from '../rules/index.ts';
import { GAME_DATA } from '../rules/game-data.ts';
import { drawDice } from '../rules/state.ts';
import { chooseBotAction } from '../sim/index.ts';
import { Motion } from '../render/motion.ts';
import { Table } from '../render/table.ts';
import { demoStart } from './demo.ts';
import { applyEvent, eventsBetween, forwardPath, viewOf } from './events.ts';

// Every rules event the demo emits must move the right piece: the table, fed the events one by one, must show the
// same tokens, buildings, dice and round as the rules state after each action. Motion is reduced so each event
// finishes at once, and the table's own state is what is compared.

function newTable(): Table {
  return new Table({
    motion: new Motion({ reducedMotion: true, request: () => {} }),
    request: () => {},
    calendar: { material: new MeshBasicMaterial(), paint: () => {} },
    tet: () => {},
    spaces: GAME_DATA.spaces,
    groups: GAME_DATA.groups,
  });
}

function expectedTokens(state: GameState): (number | null)[] {
  return state.players.map((player) => (player.out ? null : player.position));
}

describe('forwardPath', () => {
  it('walks forward one space at a time, wrapping past the last space', () => {
    expect(forwardPath(36, 0, 3)).toEqual([1, 2, 3]);
    expect(forwardPath(36, 34, 1)).toEqual([35, 0, 1]);
  });

  it('is empty when the token does not move', () => {
    expect(forwardPath(36, 5, 5)).toEqual([]);
  });
});

describe('the rules events on the table', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keeps the table in step with the rules in game %i', async (seed) => {
    const data = GAME_DATA;
    const table = newTable();
    let state = demoStart(seed);
    table.sync(viewOf(data, state));
    let view = viewOf(data, state);
    let actions = 0;
    while (!state.result && actions < 20_000) {
      actions += 1;
      const action = chooseBotAction(data, state);
      const outcome = applyAction(data, state, action);
      if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
      const events = eventsBetween(data, state, outcome.state, action);

      if (action.type === 'roll' && state.turn.stage.kind === 'roll') {
        const drawn = drawDice(state, state.turn.stage.dice);
        expect(outcome.state.random, 'the roll consumed exactly the dice shown').toEqual(drawn.random);
      }
      for (const event of events) {
        view = applyEvent(view, event);
        await table.play(event);
      }
      const shown = table.snapshot();
      expect(shown.tokens, `seed ${seed}, action ${actions} (${action.type}): tokens`).toEqual(expectedTokens(outcome.state));
      expect(shown.levels, `seed ${seed}, action ${actions}: buildings`).toEqual(viewOf(data, outcome.state).levels);
      expect(shown.round, `seed ${seed}, action ${actions}: round`).toBe(outcome.state.round);
      expect(shown.tet).toBe(isTetRound(data, outcome.state.round));
      expect(view.tokens, 'the event view and the table agree').toEqual(shown.tokens);
      const rulesView = viewOf(data, outcome.state);
      expect(shown.owners, `seed ${seed}, action ${actions}: owners`).toEqual(rulesView.owners);
      expect(shown.mortgaged, `seed ${seed}, action ${actions}: mortgages`).toEqual(rulesView.mortgaged);
      expect(view.owners, 'the event view and the rules agree on owners').toEqual(rulesView.owners);
      state = outcome.state;
    }
    expect(state.result, `seed ${seed} ended`).not.toBeNull();
  });

  it('moves only the seat that rolled, for a plain roll', () => {
    const data = GAME_DATA;
    const state = demoStart(3);
    const action = chooseBotAction(data, state);
    if (action.type !== 'roll') return;
    const outcome = applyAction(data, state, action);
    if (!outcome.ok) throw new Error(outcome.error);
    const events = eventsBetween(data, state, outcome.state, action);
    const moved = events.filter((event) => event.kind === 'move').map((event) => (event.kind === 'move' ? event.seat : -1));
    expect(moved.every((seat) => seat === state.turn.player)).toBe(true);
    expect(events[0]).toEqual({ kind: 'roll', seat: state.turn.player, dice: drawDice(state, state.turn.stage.kind === 'roll' ? state.turn.stage.dice : 2).dice });
  });
});
