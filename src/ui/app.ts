// The screen: the start menu, then the game with its panel, action bar, dialogs and name panel. It holds the screen's
// own state (drafts, which dialog was closed, the name panel) and draws from the session. Rules are never decided here:
// each control sends an action to the session, which asks the rules.
import { GAME_DATA } from '../rules/game-data.ts';
import type { GameState, PlayerId } from '../rules/state.ts';
import type { TokenKind } from '../render/pieces.ts';
import { DialogHost, type DialogSpec } from './dialogs.ts';
import { el, fill } from './dom.ts';
import { allowed, legalMoves, type Moves } from './legal.ts';
import { locale, onLocaleChange, t } from './i18n.ts';
import { defaultForm, menuScreen, type GameStart, type MenuForm, type ResumeOffer } from './menu.ts';
import { readSave, writeSave, type SavedGame } from './save.ts';
import { Sound } from './sound.ts';
import { Pace } from './pace.ts';
import { actionBar, feedRegion, header, lookup, renderFeed, seats, turnBanner } from './panel.ts';
import { propertyCard } from './nameplate.ts';
import { lineText } from './feed.ts';
import { Session, type BoardSink, type Notice, type SeatSetup } from './session.ts';
import { playerName } from './describe.ts';
import {
  answerDialog,
  auctionDialog,
  cardDialog,
  chooseDialog,
  debtDialog,
  endDialog,
  handoffDialog,
  manualDialog,
  outDialog,
  rideDialog,
  roadDialog,
  sellLevelDialog,
  type Ctx,
  type Drafts,
  type ManualKind,
} from './views.ts';

/** The table and the timing the screen needs. The stage implements this (src/render/index.ts). */
export interface BoardPort extends BoardSink {
  spaceAt(clientX: number, clientY: number): number | null;
  setTokenKinds(kinds: readonly TokenKind[]): void;
  /** Draws the calendar again, in the current language. */
  repaint(): void;
  pause(ms: number): Promise<void>;
}

export interface AppOptions {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** The seed shown in the menu first, from `?seed=` in the address. */
  readonly defaultSeed: string;
  /** The bot speed the address asks for (`?pace=`), for this page only; null when it asks for none. */
  readonly pace?: string | null;
}

export interface App {
  /** Gives the screen the table. Called once, after the stage is built. */
  attach(board: BoardPort): void;
}

const MANUAL_KINDS: readonly ManualKind[] = ['build', 'sell', 'mortgage', 'redeem', 'trade'];
const TAP_SLOP_PX = 8;
const TAP_MAX_MS = 500;

/** localStorage, or null where the browser blocks it: the game then runs without a save. */
function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function emptyDrafts(): Drafts {
  return { bid: null, trade: { partner: null, giveSpaces: [], giveCash: 0, getSpaces: [], getCash: 0 } };
}

export function mountApp(options: AppOptions): App {
  const { root, canvas } = options;
  let board: BoardPort | null = null;
  let session: Session | null = null;
  let form: MenuForm = defaultForm(options.defaultSeed);
  // The game saved in this browser (save.ts). Offered on the menu until the person chooses a new game.
  const storage = browserStorage();
  let saved: SavedGame | null = readSave(storage, GAME_DATA);
  let resumeOffered = saved !== null;
  // Sound made in code (sound.ts). Audio starts only after a press or a key; the first one unlocks it.
  const sound = new Sound(storage);
  // The bots' speed (pace.ts). The screen redraws on a change, so the switch shows the new choice.
  const pace = new Pace(storage, options.pace ?? null);
  pace.onChange(() => {
    if (session) render();
  });
  const unlockSound = () => sound.unlock();
  document.addEventListener('pointerdown', unlockSound, { capture: true });
  document.addEventListener('keydown', unlockSound, { capture: true });
  sound.onChange(() => (session ? render() : renderMenu()));
  let drafts: Drafts = emptyDrafts();
  let seatsOpen = new Set<PlayerId>();
  // The settings disclosure (language, sound, bot speed) stays open across redraws, as the seat lists do.
  const settings = { open: false };
  // The "Chi tiết" disclosure of a property card, kept across redraws like the settings.
  const cardDetails = { open: false };
  let manual: ManualKind | null = null;
  let handedOffVersion = -1;
  let dismissedKey: string | null = null;
  let nameplateSpace: number | null = null;
  let tapStart: { x: number; y: number; at: number } | null = null;
  // The notice on screen. Once shown it stays while the board moves on, until the person dismisses it.
  let openNotice: Notice | null = null;

  const noticeKeys = new WeakMap<Notice, string>();
  let noticeCount = 0;
  const keyOfNotice = (notice: Notice): string => {
    let key = noticeKeys.get(notice);
    if (!key) {
      noticeCount += 1;
      key = `notice-${noticeCount}`;
      noticeKeys.set(notice, key);
    }
    return key;
  };

  // The side panel is a column of fixed parts, top to bottom: the header, the seats, the turn line, the feed and the action
  // dock. Nothing scrolls under another part: only the feed gives up height when the column is short, and its list scrolls.
  // A redraw replaces what is inside each part; the feed and the dock keep their own nodes, so their state survives it.
  const phoneScreen = () => window.matchMedia('(max-width: 720px), (max-aspect-ratio: 4 / 5)').matches;
  const headNode = el('div', { className: 'panel-part panel-head' });
  const seatsNode = el('div', { className: 'panel-part panel-seats' });
  const turnNode = el('div', { className: 'panel-part panel-turn' });
  // Open at start on both sizes. On a phone its latest two lines always show, and a tap on its title opens the whole list.
  const feed = feedRegion(true, phoneScreen);
  const dockNode = el('div', { className: 'action-dock' });
  const gameScreen = el('div', { className: 'game-screen' }, headNode, seatsNode, turnNode, feed.root, dockNode);
  // A short line over the top of the board for a moment, so the eye stays on the board during bot turns. The feed is the
  // live region; this one is hidden from assistive technology so the same sentence is not read twice.
  const toastNode = el('p', { className: 'feed-toast', attrs: { 'aria-hidden': true, hidden: true } });
  document.body.append(toastNode);
  let toastTimer: number | undefined;
  let lastFeedTotal: number | null = null;
  const showToast = (text: string) => {
    toastNode.textContent = text;
    toastNode.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastNode.hidden = true;
    }, 2500);
  };
  // Built once: a redraw after every bot step must not close the dropdown or drop the choice in it.
  // Rebuilt when the language changes (see onLocaleChange): its labels are text from the string table.
  let lookupNode = lookup(GAME_DATA, (space) => showSpace(space));
  const overlay = el('div', { className: 'board-overlay' });
  document.body.append(overlay);

  const dialog = new DialogHost(document.body, (key, byUser) => {
    if (key.startsWith('notice-')) {
      session?.dismissNotice();
      return;
    }
    if (!byUser) return;
    if (MANUAL_KINDS.includes(key as ManualKind)) manual = null;
    else dismissedKey = key;
    // Only the dialog is drawn again. The action bar is left alone, so the control the dialog gave its focus back to is
    // still there; a full redraw could replace it while it is disabled, and the focus would jump to another control.
    if (session) syncDialog(contextFor(session));
  });

  const setScreen = (name: 'menu' | 'game') => {
    document.body.dataset['screen'] = name;
  };

  const seatLabel = (seat: PlayerId): string => playerName(seat, session?.isBot(seat) ?? false);

  function contextFor(current: Session): Ctx {
    const state: GameState = current.state;
    const moves: Moves = legalMoves(GAME_DATA, state);
    return {
      data: GAME_DATA,
      session: current,
      state,
      moves,
      enabled: current.humanTurn,
      drafts,
      allowed: (action) => allowed(GAME_DATA, state, action),
      act: (action) => {
        current.act(action);
      },
      openManual: (kind) => {
        manual = kind;
        render();
      },
      reopen: () => {
        dismissedKey = null;
        render();
      },
      refresh: () => render(),
      handedOff: () => {
        handedOffVersion = current.stateVersion;
        render();
      },
      seatLabel,
      dismissNotice: () => current.dismissNotice(),
      newGame: () => backToMenu(),
      sound,
      pace,
      seatsOpen,
      settings,
      cardDetails,
    };
  }

  /** The dialog a person must answer now, or null. Closed when the owner has dismissed it for this step. */
  function requiredDialog(ctx: Ctx): DialogSpec | null {
    const { state, session: current } = ctx;
    if (state.result) return endDialog(ctx);
    const notice = current.notice ?? (openNotice && current.isQueued(openNotice) ? openNotice : null);
    openNotice = notice;
    if (notice) {
      const key = keyOfNotice(notice);
      return notice.kind === 'card' ? cardDialog(ctx, notice, key) : outDialog(ctx, notice.player, key);
    }
    if (!current.humanTurn) return null;
    const decider = current.decider();
    const stage = state.turn.stage;
    switch (decider.role) {
      case 'debt':
        return debtDialog(ctx);
      case 'trade':
        if (stage.kind !== 'trade') return null;
        return handedOffVersion === current.stateVersion ? answerDialog(ctx, stage.trade) : handoffDialog(ctx, decider.player);
      case 'auction':
        return stage.kind === 'auction' ? auctionDialog(ctx, stage.auction.space) : null;
      case 'turn':
        switch (stage.kind) {
          case 'road':
            return roadDialog(ctx);
          case 'ride':
            return rideDialog(ctx);
          case 'choose':
            return chooseDialog(ctx);
          case 'sellLevel':
            return sellLevelDialog(ctx);
          default:
            return null;
        }
    }
  }

  /** The dialog a person opened from the action bar. It stays while the person's turn lasts. */
  function manualSpec(ctx: Ctx): DialogSpec | null {
    if (manual === null) return null;
    const { state, session: current } = ctx;
    const stillTheirs = !state.result && !current.isBot(state.turn.player) && current.decider().role === 'turn';
    if (!stillTheirs) {
      manual = null;
      return null;
    }
    return manualDialog(ctx, manual);
  }

  function syncDialog(ctx: Ctx): void {
    const required = requiredDialog(ctx);
    if (!required) dismissedKey = null;
    let spec: DialogSpec | null = null;
    if (required) spec = required.key === dismissedKey ? null : required;
    else spec = manualSpec(ctx);
    if (spec) dialog.show(spec);
    else dialog.close();
  }

  function renderNameplate(ctx: Ctx): void {
    if (nameplateSpace === null) {
      fill(overlay);
      return;
    }
    const node = propertyCard(GAME_DATA, ctx.state, nameplateSpace, (seat) => seatLabel(seat), {
      idPrefix: 'nameplate',
      details: ctx.cardDetails,
      onClose: () => {
        nameplateSpace = null;
        render();
      },
    });
    fill(overlay, node);
  }

  /** Draws the game from the session. Called after every change the session reports. */
  function render(): void {
    if (!session || document.body.dataset['screen'] !== 'game') return;
    const ctx = contextFor(session);
    keepFocus([headNode, seatsNode, feed.root, dockNode, overlay], () => {
      fill(headNode, header(ctx));
      fill(seatsNode, seats(ctx), lookupNode);
      fill(turnNode, turnBanner(ctx));
      renderFeed(feed, ctx);
      fill(dockNode, actionBar(ctx));
      renderNameplate(ctx);
    });
    // A line that is new since the last redraw goes over the board for a moment. The first redraw of a game (or of a
    // restored game) only records the count, so a loaded game does not flash its history.
    const total = session.feedTotal;
    if (lastFeedTotal !== null && total > lastFeedTotal) {
      const latest = session.feed.at(-1);
      if (latest) showToast(lineText(GAME_DATA, latest, seatLabel));
    }
    lastFeedTotal = total;
    syncDialog(ctx);
  }

  /**
   * Runs a redraw of the regions and puts the focus back on the control with the same key, so keyboard users keep their
   * place. When that control is gone (a button that was just pressed), the focus goes to the first live control.
   */
  function keepFocus(regions: HTMLElement[], redraw: () => void): void {
    const active = document.activeElement;
    const inside = active instanceof HTMLElement && regions.some((region) => region.contains(active));
    const key = inside && active instanceof HTMLElement ? active.dataset['focusKey'] : undefined;
    redraw();
    if (!inside) return;
    const same = key ? regions.map((region) => region.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]:not([disabled])`)).find((node) => node) : undefined;
    (same ?? dockNode.querySelector<HTMLElement>('button:not([disabled])'))?.focus();
  }

  function showSpace(space: number): void {
    nameplateSpace = space;
    render();
  }

  function renderMenu(): void {
    const focusKey = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset['focusKey'] : undefined;
    const offer: ResumeOffer | null =
      saved && resumeOffered
        ? {
            round: Math.min(saved.state.round, GAME_DATA.roundCap),
            players: saved.seats.length,
            resume: continueSaved,
            fresh: () => {
              resumeOffered = false;
              renderMenu();
            },
          }
        : null;
    root.replaceChildren(
      menuScreen(
        form,
        {
          redraw: renderMenu,
          start: startGame,
          sound,
        },
        offer,
      ),
    );
    if (focusKey) root.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(focusKey)}"]`)?.focus();
  }

  function startGame(game: GameStart): void {
    openGame(
      game.seats.map((seat) => ({ bot: seat.bot, token: seat.token })),
      { kind: 'new', seed: game.seed },
    );
  }

  function continueSaved(): void {
    if (!saved) return;
    const game = saved;
    saved = null;
    resumeOffered = false;
    openGame(game.seats, { kind: 'resume', game });
  }

  /** Starts a new game, or carries on a saved one, and draws it. Every action after this is saved. */
  function openGame(seats: readonly SeatSetup[], source: { kind: 'new'; seed: number } | { kind: 'resume'; game: SavedGame }): void {
    if (!board) return;
    session?.stop();
    board.setTokenKinds(seats.map((seat) => seat.token));
    const current = new Session({
      data: GAME_DATA,
      seats,
      seed: source.kind === 'new' ? source.seed : 0,
      resume: source.kind === 'resume' ? { state: source.game.state, notices: source.game.notices } : undefined,
      board,
      pause: (ms) => board?.pause(ms) ?? Promise.resolve(),
      changed: () => render(),
      persist: (next) => writeSave(storage, { seats, state: next.state, notices: next.notices }),
      sound: (cue, count) => sound.play(cue, count),
      botPauseMs: () => pace.ms,
    });
    session = current;
    drafts = emptyDrafts();
    seatsOpen = new Set<PlayerId>();
    // A new or restored game records its own count on its first redraw; a toast from the last game is put away.
    lastFeedTotal = null;
    toastNode.hidden = true;
    manual = null;
    handedOffVersion = -1;
    dismissedKey = null;
    nameplateSpace = null;
    setScreen('game');
    root.replaceChildren(gameScreen);
    current.start();
    render();
  }

  function backToMenu(): void {
    session?.stop();
    session = null;
    manual = null;
    nameplateSpace = null;
    dialog.close();
    fill(overlay);
    setScreen('menu');
    renderMenu();
  }

  // A tap on the board (not a drag) opens the name panel of the space under it.
  canvas.addEventListener('pointerdown', (event) => {
    tapStart = { x: event.clientX, y: event.clientY, at: performance.now() };
  });
  canvas.addEventListener('pointerup', (event) => {
    const start = tapStart;
    tapStart = null;
    if (!start || !board || !session) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (moved > TAP_SLOP_PX || performance.now() - start.at > TAP_MAX_MS) return;
    const space = board.spaceAt(event.clientX, event.clientY);
    if (space !== null) showSpace(space);
    else if (nameplateSpace !== null) {
      nameplateSpace = null;
      render();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || nameplateSpace === null || dialog.key !== null) return;
    nameplateSpace = null;
    render();
  });

  onLocaleChange(() => {
    document.documentElement.lang = locale();
    document.title = t('appName');
    canvas.setAttribute('aria-label', t('boardLabel'));
    lookupNode = lookup(GAME_DATA, (space) => showSpace(space));
    board?.repaint();
    if (session) render();
    else renderMenu();
  });
  document.documentElement.lang = locale();
  document.title = t('appName');
  canvas.setAttribute('aria-label', t('boardLabel'));
  setScreen('menu');
  renderMenu();

  return {
    attach(next: BoardPort): void {
      board = next;
    },
  };
}
