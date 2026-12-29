// The player panel and the action bar: round, month and Tết; each seat's cash, properties by city colour and kept cards;
// the controls for the step in play. Every control is enabled from the move list through Ctx.
import type { GameData, Group } from '../rules/game-data.ts';
import type { PlayerId } from '../rules/state.ts';
import { isTetRound } from '../rules/calendar.ts';
import { cityStreets } from '../rules/city.ts';
import { getPlayer, getProperty } from '../rules/state.ts';
import { SEAT_COLOURS, type TokenKind } from '../render/pieces.ts';
import { monthOf } from '../render/centre.ts';
import { el, fill, type Child } from './dom.ts';
import { levelName, playerName } from './describe.ts';
import { lineText, seatOf, type FeedLine } from './feed.ts';
import { PACE_KINDS, type PaceKind } from './pace.ts';
import { format } from './i18n.ts';
import { money, setLocale, locale, t, type Locale } from './i18n.ts';
import type { StringKey } from './strings/vi.ts';
import { button, roadButtons, type Ctx, type ManualKind } from './views.ts';
import { propertyCard } from './nameplate.ts';
import type { Pace } from './pace.ts';
import type { Sound } from './sound.ts';

const TOKEN_KEYS: Record<TokenKind, StringKey> = {
  scooter: 'tokenScooter',
  'non-la': 'tokenNonLa',
  'xich-lo': 'tokenXichLo',
  'ca-phe-phin': 'tokenCaPhePhin',
};

export function tokenLabel(token: TokenKind): string {
  return t(TOKEN_KEYS[token]);
}

/** The language switch: two buttons, the current language pressed. Remembered by i18n.ts. */
export function languageSwitch(): HTMLElement {
  const current = locale();
  const option = (value: Locale, label: string) =>
    el('button', {
      className: 'lang-btn',
      text: label,
      attrs: { type: 'button', 'aria-pressed': current === value, lang: value, 'data-focus-key': `lang-${value}` },
      on: { click: () => setLocale(value) },
    });
  return el('div', { className: 'lang-switch', attrs: { role: 'group', 'aria-label': t('languageLabel') } }, option('vi', t('languageVi')), option('en', t('languageEn')));
}

/** The sound switch: one button that says what it will do next. Remembered by sound.ts; the first press unlocks audio. */
export function soundSwitch(sound: Sound): HTMLElement {
  return el('button', {
    className: 'lang-btn sound-btn',
    text: sound.isMuted ? t('soundOff') : t('soundOn'),
    attrs: { type: 'button', 'data-focus-key': 'sound' },
    on: {
      click: () => {
        sound.unlock();
        sound.setMuted(!sound.isMuted);
      },
    },
  });
}

const PACE_KEYS: Record<PaceKind, StringKey> = { normal: 'paceNormal', fast: 'paceFast', skip: 'paceSkip' };

/** The bot-speed switch: three choices, the current one pressed. Remembered by pace.ts. */
export function paceSwitch(pace: Pace): HTMLElement {
  const current = pace.current;
  const option = (kind: PaceKind) =>
    el('button', {
      className: 'lang-btn',
      text: t(PACE_KEYS[kind]),
      attrs: { type: 'button', 'aria-pressed': current === kind, 'data-focus-key': `pace-${kind}` },
      on: { click: () => pace.set(kind) },
    });
  return el('div', { className: 'lang-switch pace-switch', attrs: { role: 'group', 'aria-label': t('paceLabel') } }, ...PACE_KINDS.map(option));
}

/**
 * The one slim header row: title, round and month, and the settings button. Language, sound and bot speed sit behind
 * the button, so they take no room from the seats, the turn line and the feed.
 */
export function header(ctx: Ctx): HTMLElement {
  // The rules count one round past the cap when the game ends; the screen shows the last round played.
  const round = Math.min(ctx.state.round, ctx.data.roundCap);
  const tet = isTetRound(ctx.data, round);
  return el(
    'header',
    { className: 'game-head' },
    el(
      'div',
      { className: 'round-line' },
      el('span', { className: 'app-name', text: t('appName') }),
      el('span', { className: 'round', text: `${t('panelRound', { round })} · ${t('panelMonth', { month: monthOf(round) })}` }),
      tet ? el('span', { className: 'tet-badge', text: t('panelTet') }) : null,
    ),
    settingsMenu(ctx),
    tet ? el('p', { className: 'tet-note', text: t('panelTetNote') }) : null,
  );
}

/** The settings disclosure: one button, and under it the language, sound and bot-speed switches. Its open state is the screen's. */
function settingsMenu(ctx: Ctx): HTMLElement {
  return el(
    'details',
    {
      className: 'settings',
      attrs: { open: ctx.settings.open, 'data-focus-key': 'settings' },
      on: {
        toggle: (event) => {
          ctx.settings.open = (event.target as HTMLDetailsElement).open;
        },
      },
    },
    el('summary', { className: 'settings-btn', text: t('settingsButton') }),
    el('div', { className: 'settings-menu' }, el('div', { className: 'head-controls' }, languageSwitch(), soundSwitch(ctx.sound), paceSwitch(ctx.pace))),
  );
}

/** One seat's card: its name and kind, its cash, its cities by colour, and the cards it keeps. */
function seatCard(ctx: Ctx, seat: PlayerId): HTMLElement {
  const { data, state } = ctx;
  const player = getPlayer(state, seat);
  const bot = ctx.session.isBot(seat);
  const current = state.turn.player === seat && !state.result;
  const debt = state.charges.filter((charge) => charge.from === seat).reduce((sum, charge) => sum + charge.amount, 0);
  const token = ctx.session.tokenOf(seat);
  const colour = SEAT_COLOURS[seat] ?? '#22304A';
  const owned = data.spaces.filter((_, index) => getProperty(state, index)?.owner === seat).length;

  const cityRows = data.groups.flatMap((group) => {
    const streets = cityStreets(data, group.id);
    const held = streets.filter((index) => getProperty(state, index)?.owner === seat);
    if (held.length === 0) return [];
    return [cityRow(group, held.length, streets.length, held.map((index) => streetText(data, ctx, index)))];
  });
  const others = data.spaces.flatMap((space, index) => {
    const property = getProperty(state, index);
    if (property?.owner !== seat || (space.kind !== 'station' && space.kind !== 'market')) return [];
    return [`${space.name}${property.mortgaged ? ` (${t('panelMortgaged')})` : ''}`];
  });
  const cards = player.kept.map((card) => data.decks[card.deck][card.index]?.name ?? '');

  // The seat's list of cities and cards opens on demand. Which seats are open is the screen's, so a redraw keeps it.
  const more = el(
    'details',
    {
      className: 'seat-more',
      attrs: { open: ctx.seatsOpen.has(seat), 'data-focus-key': `seat-${seat}-more` },
      on: {
        toggle: (event) => {
          const node = event.target as HTMLDetailsElement;
          if (node.open) ctx.seatsOpen.add(seat);
          else ctx.seatsOpen.delete(seat);
        },
      },
    },
    el('summary', { text: format(t('panelPropertyCount'), { n: owned }), attrs: { title: t('panelMore') } }),
    // The body is one node, so a phone can show it as a sheet over the panel (ui.css) instead of pushing the rows below.
    el(
      'div',
      { className: 'seat-more-body' },
      el('h4', { className: 'sub', text: t('panelProperties') }),
      cityRows.length > 0 || others.length > 0
        ? el('ul', { className: 'cities' }, ...cityRows, others.length > 0 ? el('li', { className: 'city' }, el('span', { className: 'city-streets', text: others.join(', ') })) : null)
        : el('p', { className: 'muted', text: t('panelNoProperties') }),
      el('h4', { className: 'sub', text: t('panelCards') }),
      cards.length > 0 ? el('p', { className: 'cards', text: cards.join(', ') }) : el('p', { className: 'muted', text: t('panelNoCards') }),
    ),
  );

  return el(
    'article',
    {
      className: 'seat',
      style: { '--seat': colour },
      attrs: { 'data-seat': seat, 'data-current': current, 'data-out': player.out },
    },
    el(
      'header',
      { className: 'seat-head' },
      el('span', { className: 'seat-swatch', attrs: { 'aria-hidden': true } }),
      el('h3', { text: playerName(seat, bot) }),
      current ? el('span', { className: 'turn-tag', text: t('panelTurn') }) : null,
    ),
    el(
      'p',
      { className: 'seat-line' },
      token ? el('span', { className: 'seat-token', text: tokenLabel(token) }) : null,
      el('span', { className: 'cash' }, el('b', { className: 'num', text: money(player.cash) }), cashNote(ctx, seat)),
    ),
    player.out ? el('p', { className: 'note', text: t('panelOut') }) : null,
    debt > 0 ? el('p', { className: 'debt', text: t('panelDebt', { amount: money(debt) }) }) : null,
    more,
  );
}

/** The change of this seat's cash made by the last step, for a short time: "+150" or "−85" (the sign is written, not only coloured). */
function cashNote(ctx: Ctx, seat: PlayerId): HTMLElement | null {
  const change = ctx.session.cashNotes.get(seat);
  if (change === undefined || change === 0) return null;
  const up = change > 0;
  const text = format(t(up ? 'cashUp' : 'cashDown'), { amount: money(Math.abs(change)) });
  return el('span', { className: `cash-note ${up ? 'up' : 'down'}`, text });
}

function cityRow(group: Group, owned: number, total: number, streets: string[]): HTMLElement {
  return el(
    'li',
    { className: 'city', style: { '--city': group.colour } },
    el('span', { className: 'city-name', text: `${group.city} · ${owned}/${total}` }),
    el('span', { className: 'city-streets', text: streets.join(', ') }),
  );
}

function streetText(data: GameData, ctx: Ctx, index: number): string {
  const property = getProperty(ctx.state, index);
  const name = data.spaces[index]?.name ?? '';
  const level = property && property.buildLevel > 0 ? ` · ${levelName(property.buildLevel)}` : '';
  const mortgaged = property?.mortgaged ? ` (${t('panelMortgaged')})` : '';
  return `${name}${level}${mortgaged}`;
}

export function seats(ctx: Ctx): HTMLElement {
  return el(
    'section',
    { className: 'seats', attrs: { 'aria-label': t('panelLabel') } },
    ...ctx.state.seats.map((seat) => seatCard(ctx, seat)),
  );
}

/**
 * A lookup for keyboard users: pick a space to read its card. A disclosure, closed by default so the seats, the turn line
 * and the feed keep the room; on a phone it is not shown (a tap on the board opens the same card, see ui.css).
 */
export function lookup(data: GameData, onPick: (space: number) => void): HTMLElement {
  const select = el(
    'select',
    { attrs: { id: 'space-lookup', 'data-focus-key': 'lookup-select' } },
    el('option', { text: t('panelLookupPick'), attrs: { value: '' } }),
    ...data.spaces.map((space, index) => el('option', { text: space.name, attrs: { value: index } })),
  );
  const form = el(
    'div',
    { className: 'lookup' },
    el('label', { className: 'field' }, el('span', { text: t('panelLookup') }), select),
    button(t('panelLookupGo'), {
      enabled: true,
      key: 'lookup-go',
      onClick: () => {
        const value = select.value;
        if (value !== '') onPick(Number(value));
      },
    }),
  );
  return el('details', { className: 'lookup-wrap' }, el('summary', { text: t('panelLookup') }), form);
}

/**
 * The action dock. The controls for the step in play: a person's controls are live only when the rules accept them. It keeps one shape for the whole game: the step's buttons and the business row are always drawn, and
 * a control that cannot be pressed is disabled, not removed. While a bot plays or a move is still playing the buttons are
 * disabled, and the dock's line says what the game waits for. `enabled` is true only when a person is to act now.
 */
export function actionBar(ctx: Ctx): HTMLElement {
  const { state, moves, enabled } = ctx;
  const decider = ctx.session.decider();
  const stage = state.turn.stage;
  const buttons: Child[] = [];

  if (!state.result) {
    switch (decider.role) {
      case 'debt':
        buttons.push(
          button(t('actOpenDebt'), { enabled, primary: true, key: 'open-debt', onClick: () => ctx.reopen() }),
          button(t('actAutoLiquidate'), { enabled: enabled && moves.autoLiquidate, key: 'auto', onClick: () => ctx.act({ type: 'autoLiquidate' }) }),
        );
        break;
      case 'trade':
        buttons.push(button(t('actOpenOffer'), { enabled, primary: true, key: 'open-offer', onClick: () => ctx.reopen() }));
        break;
      case 'auction':
        buttons.push(
          button(t('actBid'), { enabled, primary: true, key: 'open-bid', onClick: () => ctx.reopen() }),
          button(t('actPass'), { enabled: enabled && moves.passBid, key: 'pass', onClick: () => ctx.act({ type: 'passBid' }) }),
        );
        break;
      case 'turn':
        buttons.push(...turnButtons(ctx, stage.kind));
        break;
    }
  }
  // The business row (rule 1.2) is drawn in every state; outside a business step its buttons are disabled.
  const business = businessGroup(ctx, !state.result && enabled && decider.role === 'turn');

  // A buy decision shows the property's card here, beside its two buttons: the board is not covered for it.
  const buying = !state.result && decider.role === 'turn' && stage.kind === 'buy' && !ctx.session.isBot(decider.player);
  const card = buying ? propertyCard(ctx.data, state, stage.space, (seat) => ctx.seatLabel(seat), { idPrefix: 'buy-card', details: ctx.cardDetails }) : null;
  const row = el('div', { className: 'action-row' }, ...buttons);
  // When nothing in the dock can be pressed, the line says why, on the row of the disabled buttons: the dock keeps its height.
  const pressable = row.querySelector('button:not([disabled])') !== null || business.querySelector('button:not([disabled])') !== null;
  if (!pressable) row.append(el('p', { className: 'dock-note', text: dockNote(ctx) }));
  row.append(business);
  return el('section', { className: 'actions', attrs: { 'aria-label': t('actionsLabel') } }, card, row);
}

/** The dock's line when nothing in it can be pressed: a move still playing, or what the game waits for. */
function dockNote(ctx: Ctx): string {
  const decider = ctx.session.decider();
  if (ctx.session.animating && !ctx.session.isBot(decider.player)) return t('dockMoving');
  return waitingText(ctx);
}

/** What the game waits for now, in words. */
function waitingText(ctx: Ctx): string {
  const { state, session } = ctx;
  if (state.result) return t('bannerEnded');
  const decider = session.decider();
  const name = ctx.seatLabel(decider.player);
  if (session.isBot(decider.player)) {
    switch (decider.role) {
      case 'turn':
        return t('bannerBot', { name });
      case 'trade':
        return t('bannerWaitTrade', { name });
      case 'auction':
        return t('bannerWaitAuction', { name });
      case 'debt':
        return t('bannerWaitDebt', { name });
    }
  }
  switch (decider.role) {
    case 'turn':
      return t('bannerYou', { what: turnWhat(ctx) });
    case 'trade':
      return t('bannerYou', { what: t('bannerTrade') });
    case 'auction':
      return t('bannerYou', { what: t('bannerAuction') });
    case 'debt':
      return t('bannerYou', { what: t('bannerDebt') });
  }
}

/** The step the person must take in their own turn, in words. */
function turnWhat(ctx: Ctx): string {
  const stage = ctx.state.turn.stage;
  switch (stage.kind) {
    case 'roll':
      return t('bannerRoll');
    case 'buy':
      return format(t('bannerBuy'), { space: ctx.data.spaces[stage.space]?.name ?? '' });
    case 'road':
      return t('bannerRoad');
    case 'ride':
      return t('bannerRide');
    case 'choose':
      return t('bannerChoose');
    case 'sellLevel':
      return t('bannerSellLevel');
    default:
      return t('bannerAfter');
  }
}

/**
 * The turn line, under the seats and above the feed: whose turn it is and what the game waits for, in that player's colour,
 * with the last dice as two faces and their total. It is the one status line of the screen (role="status").
 */
export function turnBanner(ctx: Ctx): HTMLElement {
  const seat = ctx.session.decider().player;
  const colour = SEAT_COLOURS[seat] ?? '#22304A';
  const roll = ctx.session.lastRoll;
  const total = roll ? roll.dice.reduce((sum, die) => sum + die, 0) : 0;
  // Who the game waits for, for the browser checks (scripts/dock-e2e.mjs): a person, a bot, or nobody once the game ended.
  const waits = ctx.state.result ? 'end' : ctx.session.isBot(seat) ? 'bot' : 'person';
  return el(
    'div',
    { className: 'turn-banner', style: { '--seat': colour }, attrs: { 'data-waits': waits } },
    el('p', { className: 'status', text: waitingText(ctx), attrs: { role: 'status', 'aria-live': 'polite' } }),
    roll
      ? el(
          'p',
          { className: 'dice-line', attrs: { 'aria-label': `${t('bannerLastRoll')}: ${roll.dice.join(' + ')} = ${total}` } },
          el('span', { className: 'dice-label', text: t('bannerLastRoll'), attrs: { 'aria-hidden': true } }),
          ...roll.dice.map((die) => el('span', { className: 'die', text: String(die), attrs: { 'aria-hidden': true } })),
          el('span', { className: 'dice-total', text: format(t('bannerTotal'), { total }), attrs: { 'aria-hidden': true } }),
        )
      : null,
  );
}

/**
 * The feed region: its title is a button that opens and closes the list. The list is a flex child of the region, so it
 * can give up height when the panel is short; a disclosure element cannot. The list keeps its scroll position across
 * redraws, because the region is built once. On a phone the list is always shown (its latest lines), and a tap on the
 * title opens the whole list above the title: the region gets `expanded` (see ui.css).
 */
export interface FeedRegion {
  readonly root: HTMLElement;
  readonly summary: HTMLButtonElement;
  readonly list: HTMLElement;
}

export function feedRegion(open: boolean, phone: () => boolean): FeedRegion {
  const summary = el('button', { className: 'feed-title', attrs: { type: 'button', 'aria-expanded': open, 'data-focus-key': 'feed' } });
  const list = el('ol', { className: 'feed-list', attrs: { 'aria-live': 'polite', hidden: !open } });
  const root = el('section', { className: 'feed', attrs: { 'data-open': open } }, summary, list);
  summary.addEventListener('click', () => {
    if (phone()) {
      root.classList.toggle('expanded');
      return;
    }
    const showNow = list.hidden;
    list.hidden = !showNow;
    root.dataset['open'] = String(showNow);
    summary.setAttribute('aria-expanded', String(showNow));
  });
  return { root, summary, list };
}

/** Draws the feed, newest line first. Each line starts with its seat's colour mark. */
export function renderFeed(region: FeedRegion, ctx: Ctx): void {
  const lines: readonly FeedLine[] = ctx.session.feed;
  // The count is every line of the game, so it keeps growing after the list has dropped its oldest lines.
  region.root.dataset['count'] = String(ctx.session.feedTotal);
  region.summary.textContent = `${t('feedTitle')} · ${ctx.session.feedTotal}`;
  const name = (seat: number) => ctx.seatLabel(seat);
  const items =
    lines.length === 0
      ? [el('li', { className: 'feed-line muted', text: t('feedEmpty') })]
      : [...lines].reverse().map((line) => {
          const seat = seatOf(line);
          const colour = seat === null ? 'transparent' : (SEAT_COLOURS[seat] ?? '#22304A');
          return el(
            'li',
            { className: 'feed-line' },
            el('i', { className: 'dot', style: { '--seat': colour }, attrs: { 'aria-hidden': true } }),
            el('span', { text: lineText(ctx.data, line, name) }),
          );
        });
  fill(region.list, ...items);
}

function turnButtons(ctx: Ctx, kind: string): Child[] {
  const { moves, enabled } = ctx;
  switch (kind) {
    case 'roll':
      return [button(t('actRoll'), { enabled: enabled && moves.roll, primary: true, key: 'roll', onClick: () => ctx.act({ type: 'roll' }) })];
    case 'buy':
      return [
        button(t('actBuy'), { enabled: enabled && moves.buy, primary: true, key: 'buy', onClick: () => ctx.act({ type: 'buy' }) }),
        button(t('actDecline'), { enabled: enabled && moves.decline, key: 'decline', onClick: () => ctx.act({ type: 'decline' }) }),
      ];
    case 'road':
      return roadButtons(ctx);
    case 'ride':
      return [
        button(t('actRide'), { enabled, primary: true, key: 'open-ride', onClick: () => ctx.reopen() }),
        button(t('actStay'), { enabled: enabled && moves.stay, key: 'stay', onClick: () => ctx.act({ type: 'stay' }) }),
      ];
    case 'choose':
      return [button(t('actChoose'), { enabled, primary: true, key: 'open-choose', onClick: () => ctx.reopen() })];
    case 'sellLevel':
      return [button(t('actSellLevel'), { enabled, primary: true, key: 'open-sell-level', onClick: () => ctx.reopen() })];
    case 'after':
      return [button(t('actEndTurn'), { enabled: enabled && moves.endTurn, primary: true, key: 'end-turn', onClick: () => ctx.act({ type: 'endTurn' }) })];
    default:
      return [];
  }
}

/** Build, sell, mortgage, redeem and trade: business steps (rule 1.2), each opening its dialog. `live` is false outside them. */
function businessGroup(ctx: Ctx, live: boolean): HTMLElement {
  const { moves } = ctx;
  const open = (kind: ManualKind) => () => ctx.openManual(kind);
  return el(
    'div',
    { className: 'business', attrs: { role: 'group', 'aria-label': t('actionsLabel') } },
    button(t('actBuild'), { enabled: live && moves.build.length > 0, key: 'manual-build', onClick: open('build') }),
    button(t('actSell'), { enabled: live && moves.sell.length > 0, key: 'manual-sell', onClick: open('sell') }),
    button(t('actMortgage'), { enabled: live && moves.mortgage.length > 0, key: 'manual-mortgage', onClick: open('mortgage') }),
    button(t('actRedeem'), { enabled: live && moves.redeem.length > 0, key: 'manual-redeem', onClick: open('redeem') }),
    button(t('actTrade'), { enabled: live && moves.trade, key: 'manual-trade', onClick: open('trade') }),
  );
}

