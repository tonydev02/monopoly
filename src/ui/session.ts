// One game on the screen: the rules state, the bots' turns, and the events that are played on the board.
// The rules module is pure and returns each new state; this class is the only place the UI changes the state, and
// it does so only through applyAction. Bots act through the same actions (chooseBotAction, src/sim/bot.ts).
import { applyAction, createGame, type Action, type GameState, type Outcome } from '../rules/index.ts';
import type { Card, DeckId, GameData } from '../rules/game-data.ts';
import { type PlayerId, type Stage } from '../rules/state.ts';
import { applyEvent, eventsBetween, viewOf } from '../demo/events.ts';
import { chooseBotAction } from '../sim/index.ts';
import type { TokenKind } from '../render/pieces.ts';
import type { BoardEvent, BoardView } from '../render/view.ts';
import { cueOfEvent, cuesOfAction, type Cue } from './cues.ts';
import { drawnCard, feedLines, type FeedLine } from './feed.ts';

export { drawnCard };

/** What the session draws on: the table, which plays events and sets whole views. */
export interface BoardSink {
  sync(view: BoardView): void;
  play(event: BoardEvent): Promise<void>;
}

export interface SeatSetup {
  readonly bot: boolean;
  readonly token: TokenKind;
}

export interface SessionOptions {
  readonly data: GameData;
  readonly seats: readonly SeatSetup[];
  readonly seed: number;
  readonly board: BoardSink;
  /** Waits between bot actions so a watcher can follow the game. Resolves after about `ms`. */
  readonly pause: (ms: number) => Promise<void>;
  /** Called after every change that the screen should draw again. */
  readonly changed: () => void;
  /** A game to carry on from (a save), instead of a new one from the seed. */
  readonly resume?: { readonly state: GameState; readonly notices: readonly Notice[] };
  /** Called after every action and every dismissed notice, with what a save needs to carry on from here. */
  readonly persist?: (saved: { readonly state: GameState; readonly notices: readonly Notice[] }) => void;
  /** Plays a sound cue, `count` times, as the step it belongs to happens. */
  readonly sound?: (cue: Cue, count: number) => void;
  /** The pause after each bot action, in milliseconds, read before each pause (the speed switch can change it). */
  readonly botPauseMs?: () => number;
}

/** A pause after each bot action: long enough to read the feed line and follow the board. */
export const BOT_PAUSE_MS = 900;
/** How many lines the feed keeps. Older lines are dropped. */
export const FEED_LIMIT = 200;
/** How long a change of cash shows next to a player's cash ("+150" / "−85"). */
export const CASH_NOTE_MS = 1500;

/** Who must answer now. The turn player, unless the state waits for someone else (a trade answer, an auction bid, a debt). */
export interface Decider {
  readonly player: PlayerId;
  readonly role: 'turn' | 'trade' | 'auction' | 'debt';
}

/** Something the screen shows to a person as a dialog once the board has finished moving. */
export type Notice =
  | { readonly kind: 'card'; readonly player: PlayerId; readonly deck: DeckId; readonly index: number; readonly card: Card }
  | { readonly kind: 'out'; readonly player: PlayerId };

export function deciderOf(state: GameState): Decider {
  const debtor = state.charges[0]?.from;
  if (debtor !== undefined) return { player: debtor, role: 'debt' };
  const stage: Stage = state.turn.stage;
  if (stage.kind === 'trade') return { player: stage.trade.to, role: 'trade' };
  if (stage.kind === 'auction') return { player: stage.auction.caller, role: 'auction' };
  return { player: state.turn.player, role: 'turn' };
}

export class Session {
  state: GameState;
  private view: BoardView;
  private readonly data: GameData;
  private readonly seats: readonly SeatSetup[];
  private readonly board: BoardSink;
  private readonly pause: (ms: number) => Promise<void>;
  private readonly changed: () => void;
  private playing: Promise<void> = Promise.resolve();
  private playbackCount = 0;
  private queuedNotices: Notice[] = [];
  private version = 0;
  private stopped = false;
  private wake: (() => void) | null = null;
  private readonly persist: ((saved: { readonly state: GameState; readonly notices: readonly Notice[] }) => void) | undefined;
  private readonly sound: ((cue: Cue, count: number) => void) | undefined;
  private readonly botPauseMs: () => number;
  private feedLog: FeedLine[] = [];
  private feedTotalCount = 0;
  private lastRollValue: { readonly seat: PlayerId; readonly dice: readonly number[] } | null = null;
  private cashNotesValue: ReadonlyMap<PlayerId, number> = new Map();
  private cashNoteTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: SessionOptions) {
    this.data = options.data;
    this.seats = options.seats;
    this.board = options.board;
    this.pause = options.pause;
    this.changed = options.changed;
    this.persist = options.persist;
    this.sound = options.sound;
    this.botPauseMs = options.botPauseMs ?? (() => BOT_PAUSE_MS);
    if (options.resume) {
      this.state = options.resume.state;
      this.queuedNotices = [...options.resume.notices];
    } else {
      this.state = createGame(options.data, {
        seed: options.seed,
        playerCount: options.seats.length,
        bots: options.seats.map((seat) => seat.bot),
      });
    }
    this.view = viewOf(options.data, this.state);
  }

  /** Sets the table to the start of the game and starts the turns. */
  start(): void {
    this.save();
    this.board.sync(this.view);
    this.changed();
    void this.run();
  }

  /** Ends the session: the turn loop stops after the step in progress. */
  stop(): void {
    this.stopped = true;
    this.wake?.();
    if (this.cashNoteTimer !== null) clearTimeout(this.cashNoteTimer);
    this.cashNoteTimer = null;
  }

  /** The feed: what the rules steps did, oldest first. Kept for this game only (a save does not carry it). */
  get feed(): readonly FeedLine[] {
    return this.feedLog;
  }

  /** How many feed lines this game has had in all, including those the feed has dropped. */
  get feedTotal(): number {
    return this.feedTotalCount;
  }

  /** The last dice rolled in this game, and who rolled them; null before the first roll. */
  get lastRoll(): { readonly seat: PlayerId; readonly dice: readonly number[] } | null {
    return this.lastRollValue;
  }

  /** The change of cash of each seat made by the last step, for a short time after it (see CASH_NOTE_MS). */
  get cashNotes(): ReadonlyMap<PlayerId, number> {
    return this.cashNotesValue;
  }

  /** Counts up with each rules step; the screen uses it to tell whether a dialog it closed should come back. */
  get stateVersion(): number {
    return this.version;
  }

  /** True while the board is still moving for the last step. */
  get animating(): boolean {
    return this.playbackCount > 0;
  }

  /** What a save needs to carry on from here: the rules state and the notices not yet dismissed. */
  get saved(): { readonly state: GameState; readonly notices: readonly Notice[] } {
    return { state: this.state, notices: this.queuedNotices };
  }

  get seatCount(): number {
    return this.seats.length;
  }

  isBot(player: PlayerId): boolean {
    return this.seats[player]?.bot ?? false;
  }

  tokenOf(player: PlayerId): TokenKind | undefined {
    return this.seats[player]?.token;
  }

  decider(): Decider {
    return deciderOf(this.state);
  }

  /** True when a person (not a bot) must answer now, and the board is not moving. */
  get humanTurn(): boolean {
    return !this.state.result && !this.animating && !this.isBot(this.decider().player);
  }

  /** The oldest notice for a person, waiting until the board has stopped moving. */
  get notice(): Notice | null {
    return this.animating ? null : (this.queuedNotices[0] ?? null);
  }

  /** True while the notice is still waiting to be dismissed, even when the board is moving. */
  isQueued(notice: Notice): boolean {
    return this.queuedNotices.includes(notice);
  }

  /** Removes the notice on screen, so the next one can show. */
  dismissNotice(): void {
    this.queuedNotices = this.queuedNotices.slice(1);
    this.save();
    this.changed();
  }

  /** A person's action. The rules refuse anything that is not legal here, and the outcome says so. */
  act(action: Action): Outcome {
    if (!this.humanTurn) return { ok: false, error: 'no person is to act now' };
    return this.commit(action);
  }

  private commit(action: Action): Outcome {
    const before = this.state;
    const outcome = applyAction(this.data, before, action);
    if (!outcome.ok) return outcome;
    const events = eventsBetween(this.data, before, outcome.state, action);
    this.state = outcome.state;
    this.version += 1;
    this.collectNotices(before, outcome.state);
    this.recordStep(before, outcome.state, action, events);
    this.save();
    for (const play of cuesOfAction(before, outcome.state, action)) this.sound?.(play.cue, play.count);
    this.playEvents(events);
    this.wake?.();
    this.changed();
    return outcome;
  }

  private save(): void {
    this.persist?.(this.saved);
  }

  /** Adds the step's lines to the feed, the last dice, and the cash changes that show for a while. */
  private recordStep(before: GameState, after: GameState, action: Action, events: readonly BoardEvent[]): void {
    const lines = feedLines(this.data, before, after, action);
    this.feedTotalCount += lines.length;
    this.feedLog = [...this.feedLog, ...lines].slice(-FEED_LIMIT);
    for (const event of events) {
      if (event.kind === 'roll') this.lastRollValue = { seat: event.seat, dice: event.dice };
    }
    const notes = new Map<PlayerId, number>();
    after.players.forEach((player, seat) => {
      const change = player.cash - (before.players[seat]?.cash ?? player.cash);
      if (change !== 0) notes.set(seat, change);
    });
    this.cashNotesValue = notes;
    if (this.cashNoteTimer !== null) clearTimeout(this.cashNoteTimer);
    this.cashNoteTimer = null;
    if (notes.size > 0) {
      this.cashNoteTimer = setTimeout(() => {
        this.cashNoteTimer = null;
        this.cashNotesValue = new Map();
        this.changed();
      }, CASH_NOTE_MS);
    }
  }

  private collectNotices(before: GameState, after: GameState): void {
    before.players.forEach((player, id) => {
      if (this.isBot(id)) return;
      if (!player.out && after.players[id]?.out) this.queuedNotices.push({ kind: 'out', player: id });
    });
    const drawn = drawnCard(this.data, before, after);
    const player = before.turn.player;
    if (drawn && !this.isBot(player)) {
      const card = this.data.decks[drawn.deck][drawn.index];
      if (card) this.queuedNotices.push({ kind: 'card', player, deck: drawn.deck, index: drawn.index, card });
    }
  }

  private playEvents(events: readonly BoardEvent[]): void {
    this.playbackCount += 1;
    this.playing = this.playing
      .then(async () => {
        for (const event of events) {
          this.view = applyEvent(this.view, event);
          const play = cueOfEvent(event);
          if (play) this.sound?.(play.cue, play.count);
          await this.board.play(event);
        }
      })
      .then(
        () => {
          this.playbackCount -= 1;
          this.changed();
        },
        (error: unknown) => {
          this.playbackCount -= 1;
          // Surface the failure as a page error; the game cannot continue past a broken board.
          setTimeout(() => {
            throw error;
          });
        },
      );
  }

  /** The turn loop: bots act after a pause; a person's turn waits for `act`. */
  private async run(): Promise<void> {
    while (!this.stopped && !this.state.result) {
      await this.playing;
      if (this.stopped || this.state.result) break;
      const decider = this.decider();
      if (!this.isBot(decider.player)) {
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
        this.wake = null;
        continue;
      }
      const pauseMs = this.botPauseMs();
      if (pauseMs > 0) await this.pause(pauseMs);
      await this.playing;
      if (this.stopped || this.state.result) break;
      const outcome = this.commit(chooseBotAction(this.data, this.state));
      if (!outcome.ok) throw new Error(`the bot's action was refused: ${outcome.error}`);
    }
    this.changed();
  }
}
