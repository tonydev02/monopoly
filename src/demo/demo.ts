// The demo: a seeded bot-vs-bot game, from the start to its end, shown on the table. Each bot action goes through the
// rules (applyAction), and the events it causes are played in order on the table. Nothing here decides a result.
import { applyAction, createGame, type GameState } from '../rules/index.ts';
import { GAME_DATA } from '../rules/game-data.ts';
import { chooseBotAction } from '../sim/index.ts';
import type { Motion } from '../render/motion.ts';
import type { Table } from '../render/table.ts';
import type { BoardEvent, BoardView } from '../render/view.ts';
import { applyEvent, eventsBetween, viewOf } from './events.ts';

export const DEMO_PLAYERS = 4;
/** Pauses between bot actions, and at the end of a turn, so a watcher can follow it. Divided by the speed. */
const PAUSE_ACTION_MS = 150;
const PAUSE_TURN_MS = 400;

export function demoStart(seed: number): GameState {
  return createGame(GAME_DATA, { seed, playerCount: DEMO_PLAYERS, bots: Array.from({ length: DEMO_PLAYERS }, () => true) });
}

export class Demo {
  private state: GameState;
  private view: BoardView;
  private stopped = false;

  private readonly table: Table;
  private readonly motion: Motion;
  private readonly report: (text: string) => void;

  constructor(table: Table, motion: Motion, seed: number, report: (text: string) => void = () => {}) {
    this.table = table;
    this.motion = motion;
    this.report = report;
    this.state = demoStart(seed);
    this.view = viewOf(GAME_DATA, this.state);
    this.table.sync(this.view);
  }

  get finished(): boolean {
    return this.state.result !== null;
  }

  /** Stops the demo after the action in progress. */
  stop(): void {
    this.stopped = true;
  }

  /** Plays the game from where it stands to its end, animating every event on the table. */
  async playToEnd(): Promise<void> {
    while (!this.state.result && !this.stopped) {
      const action = chooseBotAction(GAME_DATA, this.state);
      const outcome = applyAction(GAME_DATA, this.state, action);
      if (!outcome.ok) throw new Error(`the bot chose ${action.type}, refused: ${outcome.error}`);
      const events = eventsBetween(GAME_DATA, this.state, outcome.state, action);
      this.state = outcome.state;
      for (const event of events) {
        this.view = applyEvent(this.view, event);
        this.report(describe(event));
        await this.table.play(event);
      }
      await this.motion.wait(action.type === 'endTurn' ? PAUSE_TURN_MS : PAUSE_ACTION_MS);
    }
  }

  /** Plays without animation until `round` starts (or the game ends), then sets the table to that point. */
  fastForward(round: number): void {
    while (!this.state.result && this.state.round < round) {
      const action = chooseBotAction(GAME_DATA, this.state);
      const outcome = applyAction(GAME_DATA, this.state, action);
      if (!outcome.ok) throw new Error(`the bot chose ${action.type}, refused: ${outcome.error}`);
      const events = eventsBetween(GAME_DATA, this.state, outcome.state, action);
      this.state = outcome.state;
      for (const event of events) this.view = applyEvent(this.view, event);
    }
    this.table.sync(this.view);
  }
}

/** A short line for the status text under the title. */
function describe(event: BoardEvent): string {
  switch (event.kind) {
    case 'roll':
      return `Seat ${event.seat + 1} rolls ${event.dice.join(' and ')}`;
    case 'move':
      return `Seat ${event.seat + 1} moves ${event.path.length} space${event.path.length === 1 ? '' : 's'}`;
    case 'build':
      return `Space ${event.space} at level ${event.level}`;
    case 'owner':
      return event.owner === null ? `Space ${event.space} has no owner` : `Seat ${event.owner + 1} owns space ${event.space}`;
    case 'out':
      return `Seat ${event.seat + 1} is out`;
    case 'round':
      return `Round ${event.round}${event.tet ? ' · Tết' : ''}`;
    case 'end':
      return `Seat ${event.winner + 1} wins`;
  }
}
