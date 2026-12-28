// The saved game in this browser: written after every action, read once on load. The file holds the rules state as it is
// (including the seeded random state, so a resumed game draws the same cards and dice), the seats, and the notices a
// person has not yet dismissed. Anything that is not a save of this version is ignored: no error is shown.
import type { GameData, DeckId } from '../rules/game-data.ts';
import type { GameState } from '../rules/state.ts';
import { TOKEN_KINDS, type TokenKind } from '../render/pieces.ts';
import type { Notice, SeatSetup } from './session.ts';

/** Bump when the shape of the saved state changes; a save with another number is ignored. */
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'pho-phuong.save';

export interface SavedGame {
  readonly seats: readonly SeatSetup[];
  readonly state: GameState;
  readonly notices: readonly Notice[];
}

/** A notice as it is written: a card is named by its deck and its place in the deck, so the text is read from the data again. */
type StoredNotice = { readonly kind: 'card'; readonly player: number; readonly deck: DeckId; readonly index: number } | { readonly kind: 'out'; readonly player: number };

interface StoredFile {
  readonly version: number;
  readonly seats: readonly SeatSetup[];
  readonly state: GameState;
  readonly notices: readonly StoredNotice[];
}

export function encodeGame(game: SavedGame): string {
  const notices = game.notices.map((notice): StoredNotice =>
    notice.kind === 'card'
      ? { kind: 'card', player: notice.player, deck: notice.deck, index: notice.index }
      : { kind: 'out', player: notice.player },
  );
  const file: StoredFile = { version: SAVE_VERSION, seats: game.seats, state: game.state, notices };
  return JSON.stringify(file);
}

/**
 * The saved game, or null when there is none, it is from another version, or it does not read as a game. Never throws:
 * an unreadable save is treated as no save.
 */
export function decodeGame(text: string | null, data: GameData): SavedGame | null {
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed['version'] !== SAVE_VERSION) return null;
  const seats = readSeats(parsed['seats']);
  if (!seats || !isGameState(parsed['state'], data, seats.length)) return null;
  const notices = readNotices(parsed['notices'], data);
  if (!notices) return null;
  return { seats, state: parsed['state'], notices };
}

/** Reads the save from browser storage. Blocked or missing storage means there is no save. */
export function readSave(storage: Storage | null, data: GameData): SavedGame | null {
  try {
    return decodeGame(storage?.getItem(SAVE_KEY) ?? null, data);
  } catch {
    return null;
  }
}

/** Writes the save. A failure (full or blocked storage) is reported to the console; the game goes on without a save. */
export function writeSave(storage: Storage | null, game: SavedGame): void {
  try {
    storage?.setItem(SAVE_KEY, encodeGame(game));
  } catch (error) {
    console.warn('the game could not be saved in this browser', error);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function readSeats(value: unknown): SeatSetup[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 4) return null;
  const seats: SeatSetup[] = [];
  for (const seat of value) {
    if (!isRecord(seat) || typeof seat['bot'] !== 'boolean') return null;
    const token = seat['token'];
    if (typeof token !== 'string' || !(TOKEN_KINDS as readonly string[]).includes(token)) return null;
    seats.push({ bot: seat['bot'], token: token as TokenKind });
  }
  return seats;
}

/**
 * Checks the parts of the state the screen and the rules read without checking. The rules are not re-run on load:
 * a save written by this game is trusted; this only refuses a save that is plainly not one.
 */
function isGameState(value: unknown, data: GameData, seatCount: number): value is GameState {
  if (!isRecord(value)) return false;
  const random = value['random'];
  if (!isRecord(random) || !isInteger(random['state'], 0, 0xffffffff)) return false;
  if (!isInteger(value['round'], 1) || !isInteger(value['seatIndex'], 0, seatCount - 1)) return false;
  if (!Array.isArray(value['seats']) || value['seats'].length !== seatCount) return false;
  if (!Array.isArray(value['players']) || value['players'].length !== seatCount) return false;
  if (!Array.isArray(value['properties']) || value['properties'].length !== data.spaces.length) return false;
  if (!Array.isArray(value['charges'])) return false;
  if (!isRecord(value['turn']) || !isRecord(value['turn']['stage'])) return false;
  const decks = value['decks'];
  if (!isRecord(decks)) return false;
  return Object.keys(data.decks).every((deck) => {
    const piles = decks[deck];
    return isRecord(piles) && Array.isArray(piles['draw']) && Array.isArray(piles['discard']);
  });
}

function readNotices(value: unknown, data: GameData): Notice[] | null {
  if (!Array.isArray(value)) return null;
  const notices: Notice[] = [];
  for (const item of value) {
    if (!isRecord(item) || !isInteger(item['player'], 0)) return null;
    const player = item['player'];
    if (item['kind'] === 'out') {
      notices.push({ kind: 'out', player });
      continue;
    }
    if (item['kind'] !== 'card' || typeof item['deck'] !== 'string' || !(item['deck'] in data.decks)) return null;
    const deck = item['deck'] as DeckId;
    const index = item['index'];
    const card = isInteger(index, 0) ? data.decks[deck][index] : undefined;
    if (!card || !isInteger(index, 0)) return null;
    notices.push({ kind: 'card', player, deck, index, card });
  }
  return notices;
}
