// The player panel and the action bar: round, month and Tết; each seat's cash, properties by city colour and kept cards;
// the controls for the step in play. Every control is enabled from the move list through Ctx.
import type { GameData, Group } from '../rules/game-data.ts';
import type { PlayerId } from '../rules/state.ts';
import { isTetRound } from '../rules/calendar.ts';
import { cityStreets } from '../rules/city.ts';
import { getPlayer, getProperty, inBusinessStep } from '../rules/state.ts';
import { SEAT_COLOURS, type TokenKind } from '../render/pieces.ts';
import { monthOf } from '../render/centre.ts';
import { el, type Child } from './dom.ts';
import { levelName, playerName } from './describe.ts';
import { money, setLocale, locale, t, type Locale } from './i18n.ts';
import type { StringKey } from './strings/vi.ts';
import { button, roadButtons, type Ctx, type ManualKind } from './views.ts';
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
    el('div', { className: 'head-controls' }, languageSwitch(), soundSwitch(ctx.sound)),
    tet ? el('p', { className: 'tet-note', text: t('panelTetNote') }) : null,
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

  const cityRows = data.groups.flatMap((group) => {
    const streets = cityStreets(data, group.id);
    const owned = streets.filter((index) => getProperty(state, index)?.owner === seat);
    if (owned.length === 0) return [];
    return [cityRow(group, owned.length, streets.length, owned.map((index) => streetText(data, ctx, index)))];
  });
  const others = data.spaces.flatMap((space, index) => {
    const property = getProperty(state, index);
    if (property?.owner !== seat || (space.kind !== 'station' && space.kind !== 'market')) return [];
    return [`${space.name}${property.mortgaged ? ` (${t('panelMortgaged')})` : ''}`];
  });
  const cards = player.kept.map((card) => data.decks[card.deck][card.index]?.name ?? '');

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
      el('span', { className: 'seat-kind', text: bot ? t('menuBot') : t('menuHuman') }),
      current ? el('span', { className: 'turn-tag', text: t('panelTurn') }) : null,
    ),
    token ? el('p', { className: 'seat-token', text: tokenLabel(token) }) : null,
    el('p', { className: 'cash' }, el('span', { text: t('panelCash') }), el('b', { className: 'num', text: money(player.cash) })),
    player.out ? el('p', { className: 'note', text: t('panelOut') }) : null,
    debt > 0 ? el('p', { className: 'debt', text: t('panelDebt', { amount: money(debt) }) }) : null,
    el('h4', { className: 'sub', text: t('panelProperties') }),
    cityRows.length > 0 || others.length > 0
      ? el('ul', { className: 'cities' }, ...cityRows, others.length > 0 ? el('li', { className: 'city' }, el('span', { className: 'city-streets', text: others.join(', ') })) : null)
      : el('p', { className: 'muted', text: t('panelNoProperties') }),
    el('h4', { className: 'sub', text: t('panelCards') }),
    cards.length > 0 ? el('p', { className: 'cards', text: cards.join(', ') }) : el('p', { className: 'muted', text: t('panelNoCards') }),
  );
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

/** A lookup for keyboard and touch users: pick a space to read its name, price and rent. */
export function lookup(data: GameData, onPick: (space: number) => void): HTMLElement {
  const select = el(
    'select',
    { attrs: { id: 'space-lookup', 'data-focus-key': 'lookup-select' } },
    el('option', { text: t('panelLookupPick'), attrs: { value: '' } }),
    ...data.spaces.map((space, index) => el('option', { text: space.name, attrs: { value: index } })),
  );
  return el(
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
}

/** The controls for the step in play. A person's controls are live only when the rules accept them. */
export function actionBar(ctx: Ctx): HTMLElement {
  const { state, session, moves, enabled } = ctx;
  const decider = session.decider();
  const stage = state.turn.stage;
  const buttons: Child[] = [];
  let status = '';

  if (state.result) {
    status = '';
  } else if (session.isBot(decider.player)) {
    status = t('statusBot', { name: ctx.seatLabel(decider.player) });
  } else if (decider.role === 'turn') {
    status = t('statusYou');
  } else {
    status = t('statusDecides', { name: ctx.seatLabel(decider.player) });
  }

  if (!state.result && !session.isBot(decider.player)) {
    switch (decider.role) {
      case 'debt':
        buttons.push(
          button(t('actAutoLiquidate'), { enabled: enabled && moves.autoLiquidate, primary: true, key: 'auto', onClick: () => ctx.act({ type: 'autoLiquidate' }) }),
          button(t('actOpenDebt'), { enabled, key: 'open-debt', onClick: () => ctx.reopen() }),
        );
        break;
      case 'trade':
        buttons.push(button(t('actOpenOffer'), { enabled: true, primary: true, key: 'open-offer', onClick: () => ctx.reopen() }));
        break;
      case 'auction':
        buttons.push(
          button(t('actBid'), { enabled: true, primary: true, key: 'open-bid', onClick: () => ctx.reopen() }),
          button(t('actPass'), { enabled: enabled && moves.passBid, key: 'pass', onClick: () => ctx.act({ type: 'passBid' }) }),
        );
        break;
      case 'turn':
        buttons.push(...turnButtons(ctx, stage.kind));
        break;
    }
    if (decider.role === 'turn' && (stage.kind === 'after' || stage.kind === 'buy' || (stage.kind === 'roll' && inBusinessStep(state)))) {
      buttons.push(businessGroup(ctx));
    }
  }

  return el(
    'section',
    { className: 'actions', attrs: { 'aria-label': t('actionsLabel') } },
    el('p', { className: 'status', text: status, attrs: { role: 'status', 'aria-live': 'polite' } }),
    el('div', { className: 'action-row' }, ...buttons),
  );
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

/** Build, sell, mortgage, redeem and trade: business steps (rule 1.2), each opening its dialog. */
function businessGroup(ctx: Ctx): HTMLElement {
  const { moves, enabled } = ctx;
  const open = (kind: ManualKind) => () => ctx.openManual(kind);
  return el(
    'div',
    { className: 'business', attrs: { role: 'group', 'aria-label': t('actionsLabel') } },
    button(t('actBuild'), { enabled: enabled && moves.build.length > 0, key: 'manual-build', onClick: open('build') }),
    button(t('actSell'), { enabled: enabled && moves.sell.length > 0, key: 'manual-sell', onClick: open('sell') }),
    button(t('actMortgage'), { enabled: enabled && moves.mortgage.length > 0, key: 'manual-mortgage', onClick: open('mortgage') }),
    button(t('actRedeem'), { enabled: enabled && moves.redeem.length > 0, key: 'manual-redeem', onClick: open('redeem') }),
    button(t('actTrade'), { enabled: enabled && moves.trade, key: 'manual-trade', onClick: open('trade') }),
  );
}

