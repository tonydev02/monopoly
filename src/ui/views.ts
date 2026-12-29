// The content of each dialog and of the action buttons. Every control is enabled from the move list (legal.ts), so a
// button is only live when the rules accept its action. Each builder reads the current state through Ctx.
import type { Sound } from './sound.ts';
import type { Pace } from './pace.ts';
import type { Action } from '../rules/index.ts';
import type { GameData } from '../rules/game-data.ts';
import { netWorth } from '../rules/ending.ts';
import { getPlayer, getProperty, type GameState, type PlayerId, type Trade } from '../rules/state.ts';
import { el, type Child } from './dom.ts';
import { bidMinimum, type Moves } from './legal.ts';
import { cardEffectText, deckName, levelName, nextBuildCost, propertyOf, sellRefund, spaceInfo } from './describe.ts';
import { money, numberText, t } from './i18n.ts';
import type { Notice, Session } from './session.ts';
import type { DialogSpec } from './dialogs.ts';

export type ManualKind = 'build' | 'sell' | 'mortgage' | 'redeem' | 'trade';
type RoadChoice = 'xe-om' | 'lose-roll' | 'tunnel' | 'take-pass' | 'use-card';

export interface TradeDraft {
  partner: number | null;
  giveSpaces: number[];
  giveCash: number;
  getSpaces: number[];
  getCash: number;
}

/** What the person has typed but not yet sent. Kept across redraws of the screen. */
export interface Drafts {
  bid: number | null;
  trade: TradeDraft;
}

export interface Ctx {
  readonly data: GameData;
  readonly session: Session;
  readonly state: GameState;
  readonly moves: Moves;
  /** True when a person is to act now and the board is not moving. */
  readonly enabled: boolean;
  readonly drafts: Drafts;
  allowed(action: Action): boolean;
  act(action: Action): void;
  openManual(kind: ManualKind): void;
  /** Shows the dialog for the current step again, after the person closed it. */
  reopen(): void;
  /** Redraws the screen from the current state. */
  refresh(): void;
  handedOff(): void;
  seatLabel(seat: PlayerId): string;
  dismissNotice(): void;
  newGame(): void;
  readonly sound: Sound;
  readonly pace: Pace;
  /** The seats whose list of properties and cards is open. The screen keeps it across redraws. */
  readonly seatsOpen: Set<PlayerId>;
  /** Whether the settings disclosure (language, sound, bot speed) is open. The screen keeps it across redraws. */
  readonly settings: { open: boolean };
  /** Whether a property card's "Chi tiết" disclosure is open. Shared by the cards on screen, kept across redraws. */
  readonly cardDetails: { open: boolean };
}

// ---------- small builders ----------

export interface ButtonOptions {
  readonly enabled: boolean;
  readonly primary?: boolean;
  readonly key: string;
  readonly onClick?: () => void;
}

export function button(label: string, options: ButtonOptions): HTMLButtonElement {
  return el('button', {
    className: options.primary ? 'btn primary' : 'btn',
    text: label,
    attrs: { type: 'button', disabled: !options.enabled, 'data-focus-key': options.key },
    on: options.onClick ? { click: options.onClick } : {},
  });
}

/** A row in a list: a name, a line of detail, and the action when it is pressed. */
function rowButton(name: string, detail: string, key: string, onClick: () => void): HTMLButtonElement {
  return el(
    'button',
    { className: 'row-btn', attrs: { type: 'button', 'data-focus-key': key }, on: { click: onClick } },
    el('span', { className: 'row-name', text: name }),
    el('span', { className: 'row-detail', text: detail }),
  );
}

function list(rows: Child[]): HTMLElement {
  return el('div', { className: 'row-list' }, ...rows);
}

function para(text: string): HTMLElement {
  return el('p', { className: 'dialog-text', text });
}

function footer(...buttons: Child[]): HTMLElement {
  return el('div', { className: 'dialog-actions' }, ...buttons);
}

function spaceName(ctx: Ctx, index: number): string {
  return ctx.data.spaces[index]?.name ?? '';
}

function cashOf(ctx: Ctx, seat: PlayerId): number {
  return getPlayer(ctx.state, seat).cash;
}

function ownedBy(ctx: Ctx, seat: PlayerId): number[] {
  return ctx.data.spaces.flatMap((_, index) => {
    const property = getProperty(ctx.state, index);
    return property && property.owner === seat ? [index] : [];
  });
}

// ---------- the dialogs the screen opens by itself ----------

export function auctionDialog(ctx: Ctx, space: number): DialogSpec {
  return {
    key: 'auction',
    title: t('dlgAuctionTitle', { name: spaceName(ctx, space) }),
    dismissible: true,
    content: () => {
      const stage = ctx.state.turn.stage;
      const auction = stage.kind === 'auction' ? stage.auction : null;
      const price = propertyOf(ctx.data, space)?.price ?? 0;
      const opening = Math.ceil((price * ctx.data.auction.openingBidPercent) / 100);
      const minimum = bidMinimum(ctx.data, ctx.state);
      const high = auction?.high ?? null;
      const draft = ctx.drafts.bid ?? minimum;
      const canBid = (amount: number) => ctx.enabled && minimum > 0 && Number.isInteger(amount) && ctx.allowed({ type: 'bid', amount });
      const bidButton = button(t('actBid'), {
        enabled: canBid(draft),
        primary: true,
        key: 'bid',
        onClick: () => {
          ctx.drafts.bid = null;
          ctx.act({ type: 'bid', amount: draft });
        },
      });
      const input = el('input', {
        attrs: {
          type: 'number',
          inputmode: 'numeric',
          min: minimum,
          step: 1,
          value: draft,
          id: 'bid-input',
          'data-focus-key': 'bid-input',
          'aria-describedby': 'bid-hint',
        },
        on: {
          input: (event) => {
            const value = Number((event.target as HTMLInputElement).value);
            ctx.drafts.bid = Number.isInteger(value) ? value : null;
            bidButton.disabled = !canBid(value);
          },
        },
      });
      return [
        para(t('dlgAuctionBody', { opening: money(opening), step: money(ctx.data.auction.minimumRaise) })),
        para(t('dlgAuctionCaller', { name: ctx.seatLabel(auction?.caller ?? ctx.state.turn.player) })),
        para(high ? t('dlgAuctionHigh', { name: ctx.seatLabel(high.player), amount: money(high.amount) }) : t('dlgAuctionNoBid')),
        el('label', { className: 'field' }, el('span', { text: t('dlgBidLabel') }), input),
        el('p', { className: 'hint', attrs: { id: 'bid-hint' }, text: t('dlgBidMin', { min: numberText(minimum) }) }),
        footer(
          bidButton,
          button(t('actPass'), { enabled: ctx.enabled && ctx.moves.passBid, key: 'pass', onClick: () => ctx.act({ type: 'passBid' }) }),
        ),
      ];
    },
  };
}

export function roadDialog(ctx: Ctx): DialogSpec {
  const jam = getPlayer(ctx.state, ctx.state.turn.player).road === 'jam';
  return {
    key: 'road',
    title: jam ? t('dlgRoadTitleJam') : t('dlgRoadTitlePass'),
    dismissible: true,
    content: () => [para(jam ? t('dlgRoadBodyJam') : t('dlgRoadBodyPass')), footer(...roadButtons(ctx))],
  };
}

/** The road choices the rules offer this turn (Kẹt Xe or Đèo Hải Vân), as buttons. */
export function roadButtons(ctx: Ctx): HTMLButtonElement[] {
  const labels: Record<RoadChoice, () => string> = {
    'xe-om': () => t('actRoadPay', { fee: numberText(ctx.data.trafficJamReleaseFee) }),
    'lose-roll': () => t('actRoadWait'),
    tunnel: () => t('actRoadTunnel', { fee: numberText(ctx.data.passTunnelFee) }),
    'take-pass': () => t('actRoadSlow'),
    'use-card': () => t('actRoadCard'),
  };
  const order: RoadChoice[] = ['xe-om', 'lose-roll', 'tunnel', 'take-pass', 'use-card'];
  const paid: RoadChoice[] = ['xe-om', 'tunnel', 'use-card'];
  const offered = order.filter((choice) => ctx.moves.road.includes(choice));
  // The paid choices are primary; when none is offered, the first choice is, so the step always has a clear way forward.
  const primary = (choice: RoadChoice) => paid.includes(choice) || (!offered.some((c) => paid.includes(c)) && choice === offered[0]);
  return offered.map((choice) =>
    button(labels[choice](), {
      enabled: ctx.enabled,
      primary: primary(choice),
      key: `road-${choice}`,
      onClick: () => ctx.act({ type: 'road', choice }),
    }),
  );
}

export function rideDialog(ctx: Ctx): DialogSpec {
  return {
    key: 'ride',
    title: t('dlgRideTitle'),
    dismissible: true,
    content: () => [
      para(t('dlgRideBody')),
      ctx.moves.ride.length > 0
        ? list(ctx.moves.ride.map((space) => rowButton(spaceName(ctx, space), t('dlgRideStations'), `ride-${space}`, () => ctx.act({ type: 'ride', space }))))
        : null,
      footer(button(t('actStay'), { enabled: ctx.enabled && ctx.moves.stay, key: 'stay', onClick: () => ctx.act({ type: 'stay' }) })),
    ],
  };
}

export function chooseDialog(ctx: Ctx): DialogSpec {
  return {
    key: 'choose',
    title: t('dlgChooseTitle'),
    dismissible: true,
    content: () => [
      para(t('dlgChooseBody')),
      list(
        ctx.moves.choose.map((space) => {
          const kind = spaceInfo(ctx.data, ctx.state, space, (seat) => ctx.seatLabel(seat))?.kicker ?? '';
          return rowButton(spaceName(ctx, space), kind, `choose-${space}`, () => ctx.act({ type: 'chooseSpace', space }));
        }),
      ),
    ],
  };
}

export function sellLevelDialog(ctx: Ctx): DialogSpec {
  return {
    key: 'sell-level',
    title: t('dlgSellLevelTitle'),
    dismissible: true,
    content: () => [para(t('dlgSellLevelBody')), sellList(ctx)],
  };
}

export function debtDialog(ctx: Ctx): DialogSpec {
  return {
    key: 'debt',
    title: t('dlgDebtTitle'),
    dismissible: true,
    content: () => {
      const charge = ctx.state.charges[0];
      const to = charge ? (charge.to === 'bank' ? t('dlgDebtBank') : ctx.seatLabel(charge.to)) : '';
      return [
        para(t('dlgDebtBody', { amount: money(charge?.amount ?? 0), to, cash: money(cashOf(ctx, charge?.from ?? ctx.state.turn.player)) })),
        para(t('dlgDebtRule')),
        footer(
          button(t('actAutoLiquidate'), {
            enabled: ctx.enabled && ctx.moves.autoLiquidate,
            primary: true,
            key: 'auto',
            onClick: () => ctx.act({ type: 'autoLiquidate' }),
          }),
          ctx.moves.rentCard
            ? button(t('actRentCard'), { enabled: ctx.enabled, key: 'rent-card', onClick: () => ctx.act({ type: 'useRentCard' }) })
            : null,
        ),
        el('h3', { className: 'section-title', text: t('dlgDebtSection') }),
        sellList(ctx),
        mortgageList(ctx, 'mortgage'),
      ];
    },
  };
}

export function handoffDialog(ctx: Ctx, player: PlayerId): DialogSpec {
  const name = ctx.seatLabel(player);
  return {
    key: 'handoff',
    title: t('dlgHandoffTitle', { name }),
    dismissible: false,
    content: () => [
      para(t('dlgHandoffBody', { name })),
      footer(button(t('actHandoff', { name }), { enabled: true, primary: true, key: 'handoff', onClick: () => ctx.handedOff() })),
    ],
  };
}

export function answerDialog(ctx: Ctx, trade: Trade): DialogSpec {
  return {
    key: 'answer',
    title: t('dlgTradeAnswerTitle', { name: ctx.seatLabel(ctx.state.turn.player) }),
    dismissible: false,
    content: () => [
      para(
        t('dlgTradeAnswerBody', {
          give: offerText(ctx, trade.give.spaces, trade.give.cash),
          get: offerText(ctx, trade.get.spaces, trade.get.cash),
        }),
      ),
      footer(
        button(t('actAccept'), { enabled: ctx.enabled && ctx.moves.accept, primary: true, key: 'accept', onClick: () => ctx.act({ type: 'answerTrade', accept: true }) }),
        button(t('actRefuse'), { enabled: ctx.enabled && ctx.moves.refuse, key: 'refuse', onClick: () => ctx.act({ type: 'answerTrade', accept: false }) }),
      ),
    ],
  };
}

function offerText(ctx: Ctx, spaces: readonly number[], cash: number): string {
  const parts = spaces.map((space) => spaceName(ctx, space));
  if (cash > 0) parts.push(money(cash));
  return parts.length > 0 ? parts.join(', ') : t('dlgTradeNothing');
}

/** A card drawn by a person. `key` is the notice's identity, so the same card is not shown twice. */
export function cardDialog(ctx: Ctx, notice: Extract<Notice, { kind: 'card' }>, key: string): DialogSpec {
  return {
    key,
    kind: 'card',
    title: t('dlgCardTitle'),
    dismissible: true,
    content: () => [
      el('p', { className: 'card-name', text: notice.card.name }),
      el('p', { className: 'hint', text: t('dlgCardDeck', { deck: deckName(ctx.data, notice.deck) }) }),
      para(cardEffectText(ctx.data, notice.card.effect)),
      notice.card.effect.kind === 'keep' ? para(t('dlgCardKeep')) : null,
      footer(button(t('actContinue'), { enabled: true, primary: true, key: 'continue', onClick: () => ctx.dismissNotice() })),
    ],
  };
}

export function outDialog(ctx: Ctx, player: PlayerId, key: string): DialogSpec {
  return {
    key,
    kind: 'out',
    title: t('dlgOutTitle', { name: ctx.seatLabel(player) }),
    dismissible: true,
    content: () => [para(t('dlgOutBody')), footer(button(t('actContinue'), { enabled: true, primary: true, key: 'continue', onClick: () => ctx.dismissNotice() }))],
  };
}

export function endDialog(ctx: Ctx): DialogSpec {
  return {
    key: 'end',
    title: t('dlgEndTitle'),
    dismissible: false,
    content: () => {
      const result = ctx.state.result;
      if (!result) return [];
      const winner = ctx.seatLabel(result.winner);
      const ranking = ctx.state.seats
        .map((seat) => ({ seat, worth: netWorth(ctx.data, ctx.state, seat), out: getPlayer(ctx.state, seat).out }))
        .sort((a, b) => b.worth - a.worth || a.seat - b.seat);
      return [
        para(result.reason === 'last-standing' ? t('dlgEndLast', { name: winner }) : t('dlgEndRound', { cap: ctx.data.roundCap, name: winner })),
        el(
          'table',
          { className: 'standings' },
          el('caption', { className: 'section-title', text: t('dlgEndNetWorth') }),
          el(
            'tbody',
            {},
            ...ranking.map((row) =>
              el(
                'tr',
                { attrs: { 'data-winner': row.seat === result.winner } },
                el('th', { attrs: { scope: 'row' }, text: ctx.seatLabel(row.seat) }),
                el('td', { className: 'num', text: row.out ? t('dlgEndOut') : money(row.worth) }),
              ),
            ),
          ),
        ),
        footer(button(t('dlgEndPlayAgain'), { enabled: true, primary: true, key: 'new-game', onClick: () => ctx.newGame() })),
      ];
    },
  };
}

// ---------- the dialogs the person opens from the action bar ----------

export function manualDialog(ctx: Ctx, kind: ManualKind): DialogSpec {
  switch (kind) {
    case 'build':
      return { key: 'build', title: t('dlgBuildTitle'), dismissible: true, content: () => [para(t('dlgBuildBody')), buildList(ctx)] };
    case 'sell':
      return { key: 'sell', title: t('dlgSellTitle'), dismissible: true, content: () => [para(t('dlgSellBody')), sellList(ctx)] };
    case 'mortgage':
      return { key: 'mortgage', title: t('dlgMortgageTitle'), dismissible: true, content: () => [para(t('dlgMortgageBody')), mortgageList(ctx, 'mortgage')] };
    case 'redeem':
      return { key: 'redeem', title: t('dlgRedeemTitle'), dismissible: true, content: () => [para(t('dlgRedeemBody')), mortgageList(ctx, 'redeem')] };
    case 'trade':
      return { key: 'trade', title: t('dlgTradeTitle'), dismissible: true, content: () => [tradeForm(ctx)] };
  }
}

function buildList(ctx: Ctx): HTMLElement {
  if (ctx.moves.build.length === 0) return para(t('dlgNothingToBuild'));
  return list(
    ctx.moves.build.map((space) => {
      const level = getProperty(ctx.state, space)?.buildLevel ?? 0;
      const detail = `${levelName(level)} → ${levelName(level + 1)} · ${money(nextBuildCost(ctx.data, ctx.state, space) ?? 0)}`;
      return rowButton(spaceName(ctx, space), detail, `build-${space}`, () => ctx.act({ type: 'build', space }));
    }),
  );
}

function sellList(ctx: Ctx): HTMLElement {
  if (ctx.moves.sell.length === 0) return para(t('dlgNothingToSell'));
  return list(
    ctx.moves.sell.map((space) => {
      const level = getProperty(ctx.state, space)?.buildLevel ?? 0;
      const detail = `${levelName(level)} · ${money(sellRefund(ctx.data, ctx.state, space) ?? 0)}`;
      return rowButton(spaceName(ctx, space), detail, `sell-${space}`, () => ctx.act({ type: 'sell', space }));
    }),
  );
}

function mortgageList(ctx: Ctx, kind: 'mortgage' | 'redeem'): HTMLElement {
  const spaces = kind === 'mortgage' ? ctx.moves.mortgage : ctx.moves.redeem;
  if (spaces.length === 0) return para(t(kind === 'mortgage' ? 'dlgNothingToMortgage' : 'dlgNothingToRedeem'));
  return list(
    spaces.map((space) => {
      const property = propertyOf(ctx.data, space);
      const value = property ? (kind === 'mortgage' ? property.mortgage : property.redeem) : 0;
      return rowButton(spaceName(ctx, space), money(value), `${kind}-${space}`, () => ctx.act({ type: kind, space }));
    }),
  );
}

/**
 * The trade form. A field change updates the draft and the send button in place (so typing keeps its place); a change
 * of partner redraws the form, because the lists of properties change with it.
 */
function tradeForm(ctx: Ctx): HTMLElement {
  const me = ctx.state.turn.player;
  const others = ctx.state.seats.filter((seat) => seat !== me && !getPlayer(ctx.state, seat).out);
  const draft = ctx.drafts.trade;
  if (draft.partner === null || !others.includes(draft.partner)) draft.partner = others[0] ?? null;
  const partner = draft.partner;
  const mine = ownedBy(ctx, me);
  const theirs = partner === null ? [] : ownedBy(ctx, partner);
  draft.giveSpaces = draft.giveSpaces.filter((space) => mine.includes(space));
  draft.getSpaces = draft.getSpaces.filter((space) => theirs.includes(space));

  const tradeNow = (): Trade => ({
    to: partner ?? me,
    give: { spaces: [...draft.giveSpaces], cash: draft.giveCash },
    get: { spaces: [...draft.getSpaces], cash: draft.getCash },
  });
  const send = el('button', { className: 'btn primary', text: t('actSendTrade'), attrs: { type: 'button', 'data-focus-key': 'send' } });
  const note = el('p', { className: 'hint', attrs: { role: 'status' } });
  const refreshSend = () => {
    const trade = tradeNow();
    const empty = trade.give.spaces.length + trade.get.spaces.length + trade.give.cash + trade.get.cash === 0;
    const legal = !empty && ctx.enabled && ctx.moves.trade && partner !== null && ctx.allowed({ type: 'propose', trade });
    send.disabled = !legal;
    note.textContent = empty ? t('dlgTradeNeedsSomething') : ctx.enabled && !legal ? t('dlgTradeInvalid') : '';
  };
  send.addEventListener('click', () => {
    const trade = tradeNow();
    ctx.drafts.trade = { partner: null, giveSpaces: [], giveCash: 0, getSpaces: [], getCash: 0 };
    ctx.act({ type: 'propose', trade });
  });

  const checkboxes = (spaces: readonly number[], side: 'give' | 'get') =>
    spaces.map((space) => {
      const selected = side === 'give' ? draft.giveSpaces : draft.getSpaces;
      return el(
        'label',
        { className: 'check' },
        el('input', {
          attrs: { type: 'checkbox', checked: selected.includes(space), 'data-focus-key': `${side}-${space}` },
          on: {
            change: (event) => {
              const on = (event.target as HTMLInputElement).checked;
              const next = on ? [...selected, space] : selected.filter((value) => value !== space);
              if (side === 'give') draft.giveSpaces = next;
              else draft.getSpaces = next;
              refreshSend();
            },
          },
        }),
        el('span', { text: spaceName(ctx, space) }),
      );
    });

  const cashField = (label: string, value: number, key: string, set: (value: number) => void) =>
    el(
      'label',
      { className: 'field' },
      el('span', { text: label }),
      el('input', {
        attrs: { type: 'number', inputmode: 'numeric', min: 0, step: 1, value, 'data-focus-key': key },
        on: {
          input: (event) => {
            const parsed = Number((event.target as HTMLInputElement).value);
            set(Number.isInteger(parsed) && parsed >= 0 ? parsed : 0);
            refreshSend();
          },
        },
      }),
    );

  const partnerSelect = el(
    'select',
    {
      attrs: { id: 'trade-partner', 'data-focus-key': 'partner' },
      on: {
        change: (event) => {
          draft.partner = Number((event.target as HTMLSelectElement).value);
          draft.getSpaces = [];
          ctx.refresh();
        },
      },
    },
    ...others.map((seat) => el('option', { text: ctx.seatLabel(seat), attrs: { value: seat, selected: seat === partner } })),
  );

  const form = el(
    'form',
    { className: 'trade-form', on: { submit: (event) => event.preventDefault() } },
    el('label', { className: 'field' }, el('span', { text: t('dlgTradeWith') }), partnerSelect),
    el(
      'fieldset',
      { className: 'pick' },
      el('legend', { text: `${t('dlgTradeGive')}: ${t('dlgTradeSpaces')}` }),
      ...(mine.length > 0 ? checkboxes(mine, 'give') : [para(t('dlgTradeNothing'))]),
      cashField(t('dlgTradeCash'), draft.giveCash, 'give-cash', (value) => {
        draft.giveCash = value;
      }),
    ),
    el(
      'fieldset',
      { className: 'pick' },
      el('legend', { text: `${t('dlgTradeGet')}: ${t('dlgTradeSpaces')}` }),
      ...(theirs.length > 0 ? checkboxes(theirs, 'get') : [para(t('dlgTradeNothing'))]),
      cashField(t('dlgTradeCash'), draft.getCash, 'get-cash', (value) => {
        draft.getCash = value;
      }),
    ),
    note,
    footer(send),
  );
  refreshSend();
  return form;
}

