// The start menu: how many players, which seats are people and which are bots, a token for each seat, and an optional
// seed. Nothing here touches the rules; Start hands the choices to the app, which makes the game.
import { TOKEN_KINDS, type TokenKind } from '../render/pieces.ts';
import { el, type Child } from './dom.ts';
import { t } from './i18n.ts';
import { languageSwitch, soundSwitch, tokenLabel } from './panel.ts';
import type { Sound } from './sound.ts';

export interface SeatChoice {
  bot: boolean;
  token: TokenKind;
}

export interface MenuForm {
  players: 2 | 3 | 4;
  seats: SeatChoice[];
  /** The seed as typed. Empty means a random game. */
  seed: string;
}

export interface GameStart {
  readonly seats: readonly SeatChoice[];
  readonly seed: number;
}

export const MAX_SEED = 999_999_999;

export function defaultForm(seed: string): MenuForm {
  return {
    players: 2,
    seats: [
      { bot: false, token: TOKEN_KINDS[0] },
      { bot: true, token: TOKEN_KINDS[1] },
      { bot: true, token: TOKEN_KINDS[2] },
      { bot: true, token: TOKEN_KINDS[3] },
    ],
    seed,
  };
}

/** The seed as a number, `null` for an empty field (a random game), or `undefined` when the text is not a seed. */
export function parseSeed(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d{1,9}$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return value >= 1 && value <= MAX_SEED ? value : undefined;
}

/** What is wrong with the form, as a message, or null when Start can be pressed. */
export function formError(form: MenuForm): string | null {
  const chosen = form.seats.slice(0, form.players).map((seat) => seat.token);
  if (new Set(chosen).size !== chosen.length) return t('menuErrorTokens');
  if (parseSeed(form.seed) === undefined) return t('menuErrorSeed');
  return null;
}

/** The game to start from a valid form. A blank seed draws one at random, so the game can be seen again by its number. */
export function gameStart(form: MenuForm): GameStart {
  const parsed = parseSeed(form.seed);
  const seed = parsed ?? 1 + Math.floor(Math.random() * MAX_SEED);
  return { seats: form.seats.slice(0, form.players), seed };
}

/** The offer to carry on a saved game, shown above the form. `fresh` hides the offer; the saved game stays until a new one starts. */
export interface ResumeOffer {
  readonly round: number;
  readonly players: number;
  readonly resume: () => void;
  readonly fresh: () => void;
}

export interface MenuHandlers {
  /** The number of players changed: the menu is drawn again. */
  readonly redraw: () => void;
  readonly start: (game: GameStart) => void;
  readonly sound: Sound;
}

function resumePanel(offer: ResumeOffer): HTMLElement {
  return el(
    'section',
    { className: 'resume', attrs: { 'aria-labelledby': 'resume-title' } },
    el('h2', { className: 'resume-title', text: t('resumeTitle'), attrs: { id: 'resume-title' } }),
    el('p', { className: 'hint', text: t('resumeBody', { round: offer.round, players: offer.players }) }),
    el(
      'div',
      { className: 'menu-actions' },
      el('button', {
        className: 'btn primary',
        text: t('resumeContinue'),
        attrs: { type: 'button', 'data-focus-key': 'resume' },
        on: { click: offer.resume },
      }),
      el('button', {
        className: 'btn',
        text: t('resumeNew'),
        attrs: { type: 'button', 'data-focus-key': 'resume-new' },
        on: { click: offer.fresh },
      }),
    ),
  );
}

/** The menu. The form object is kept by the caller, so a redraw (for example a language switch) keeps the choices. */
export function menuScreen(form: MenuForm, handlers: MenuHandlers, offer: ResumeOffer | null = null): HTMLElement {
  const error = el('p', { className: 'form-error', attrs: { role: 'alert', id: 'menu-error' } });
  const start = el('button', {
    className: 'btn primary wide',
    text: t('menuStart'),
    attrs: { type: 'button', 'data-focus-key': 'start' },
    on: {
      click: () => {
        if (formError(form) === null) handlers.start(gameStart(form));
      },
    },
  });
  const refreshValidity = () => {
    const message = formError(form);
    error.textContent = message ?? '';
    start.disabled = message !== null;
  };

  const playerChoice = (count: 2 | 3 | 4) =>
    el(
      'label',
      { className: 'choice' },
      el('input', {
        attrs: { type: 'radio', name: 'players', value: count, checked: form.players === count, 'data-focus-key': `players-${count}` },
        on: {
          change: () => {
            form.players = count;
            handlers.redraw();
          },
        },
      }),
      el('span', { text: String(count) }),
    );

  const seatRow = (index: number): HTMLElement => {
    const seat = form.seats[index] ?? { bot: true, token: TOKEN_KINDS[index] ?? 'scooter' };
    const kindRadio = (bot: boolean, label: string) =>
      el(
        'label',
        { className: 'choice' },
        el('input', {
          attrs: { type: 'radio', name: `seat-${index}-kind`, value: bot ? 'bot' : 'person', checked: seat.bot === bot, 'data-focus-key': `kind-${index}-${bot ? 'bot' : 'person'}` },
          on: {
            change: () => {
              seat.bot = bot;
              refreshValidity();
            },
          },
        }),
        el('span', { text: label }),
      );
    const tokenSelect = el(
      'select',
      {
        attrs: { id: `token-${index}`, 'data-focus-key': `token-${index}` },
        on: {
          change: (event) => {
            seat.token = (event.target as HTMLSelectElement).value as TokenKind;
            refreshValidity();
          },
        },
      },
      ...TOKEN_KINDS.map((kind) => el('option', { text: tokenLabel(kind), attrs: { value: kind, selected: seat.token === kind } })),
    );
    form.seats[index] = seat;
    return el(
      'fieldset',
      { className: 'seat-setup' },
      el('legend', { text: t('menuSeatKind', { n: index + 1 }) }),
      el('div', { className: 'choices' }, kindRadio(false, t('menuHuman')), kindRadio(true, t('menuBot'))),
      el('label', { className: 'field' }, el('span', { text: t('menuToken') }), tokenSelect),
    );
  };

  const seedInput = el('input', {
    attrs: {
      id: 'seed',
      type: 'text',
      inputmode: 'numeric',
      autocomplete: 'off',
      value: form.seed,
      placeholder: '',
      'aria-describedby': 'seed-hint',
      'data-focus-key': 'seed',
    },
    on: {
      input: (event) => {
        form.seed = (event.target as HTMLInputElement).value;
        refreshValidity();
      },
    },
  });

  const body: Child[] = [
    el(
      'header',
      { className: 'menu-head' },
      el('h1', { className: 'menu-title', text: t('appName') }),
      el('p', { className: 'tagline', text: t('tagline') }),
      el('div', { className: 'head-controls' }, languageSwitch(), soundSwitch(handlers.sound)),
    ),
    offer ? resumePanel(offer) : null,
    el(
      'form',
      { className: 'menu-form', on: { submit: (event) => event.preventDefault() } },
      el(
        'fieldset',
        { className: 'players' },
        el('legend', { text: t('menuPlayers') }),
        el('div', { className: 'choices' }, playerChoice(2), playerChoice(3), playerChoice(4)),
        el('p', { className: 'hint', text: t('menuPlayersNote') }),
      ),
      ...Array.from({ length: form.players }, (_, index) => seatRow(index)),
      el(
        'div',
        { className: 'seed' },
        el('label', { className: 'field' }, el('span', { text: t('menuSeed') }), seedInput),
        el('p', { className: 'hint', attrs: { id: 'seed-hint' }, text: t('menuSeedHint') }),
      ),
      error,
      el('div', { className: 'menu-actions' }, start),
    ),
  ];
  refreshValidity();
  return el('div', { className: 'menu-screen' }, ...body);
}
