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
import { defaultForm, menuScreen, type GameStart, type MenuForm } from './menu.ts';
import { actionBar, header, lookup, seats } from './panel.ts';
import { nameplate } from './nameplate.ts';
import { Session, type BoardSink, type Notice, type SeatSetup } from './session.ts';
import { playerName } from './describe.ts';
import {
  answerDialog,
  auctionDialog,
  buyDialog,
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
  pause(ms: number): Promise<void>;
}

export interface AppOptions {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** The seed shown in the menu first, from `?seed=` in the address. */
  readonly defaultSeed: string;
}

export interface App {
  /** Gives the screen the table. Called once, after the stage is built. */
  attach(board: BoardPort): void;
}

const MANUAL_KINDS: readonly ManualKind[] = ['build', 'sell', 'mortgage', 'redeem', 'trade'];
const TAP_SLOP_PX = 8;
const TAP_MAX_MS = 500;

function emptyDrafts(): Drafts {
  return { bid: null, trade: { partner: null, giveSpaces: [], giveCash: 0, getSpaces: [], getCash: 0 } };
}

export function mountApp(options: AppOptions): App {
  const { root, canvas } = options;
  let board: BoardPort | null = null;
  let session: Session | null = null;
  let form: MenuForm = defaultForm(options.defaultSeed);
  let drafts: Drafts = emptyDrafts();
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

  // The game screen keeps two regions; a redraw replaces what is inside them, so the scroll position of the panel stays.
  const scrollNode = el('div', { className: 'panel-scroll' });
  const dockNode = el('div', { className: 'action-dock' });
  const gameScreen = el('div', { className: 'game-screen' }, scrollNode, dockNode);
  // Built once: a redraw after every bot step must not close the dropdown or drop the choice in it.
  const lookupNode = lookup(GAME_DATA, (space) => showSpace(space));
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
    render();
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
          case 'buy':
            return buyDialog(ctx, stage.space);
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
    const node = nameplate(GAME_DATA, ctx.state, nameplateSpace, (seat) => seatLabel(seat), () => {
      nameplateSpace = null;
      render();
    });
    fill(overlay, node);
  }

  /** Draws the game from the session. Called after every change the session reports. */
  function render(): void {
    if (!session || document.body.dataset['screen'] !== 'game') return;
    const ctx = contextFor(session);
    keepFocus([scrollNode, dockNode, overlay], () => {
      fill(scrollNode, header(ctx), seats(ctx), lookupNode);
      fill(dockNode, actionBar(ctx));
      renderNameplate(ctx);
    });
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
    root.replaceChildren(
      menuScreen(form, {
        redraw: renderMenu,
        start: startGame,
      }),
    );
    if (focusKey) root.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(focusKey)}"]`)?.focus();
  }

  function startGame(game: GameStart): void {
    if (!board) return;
    session?.stop();
    const seats: SeatSetup[] = game.seats.map((seat) => ({ bot: seat.bot, token: seat.token }));
    board.setTokenKinds(seats.map((seat) => seat.token));
    const current = new Session({
      data: GAME_DATA,
      seats,
      seed: game.seed,
      board,
      pause: (ms) => board?.pause(ms) ?? Promise.resolve(),
      changed: () => render(),
    });
    session = current;
    drafts = emptyDrafts();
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
