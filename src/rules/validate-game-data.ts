import type { GameData } from './game-data.ts';

// Checks a game data object before the rules use it. The input is unknown, as a loaded
// file would be, so every field is checked at run time: board size and kinds, group
// references, whole-number money, rent levels, deck sizes, and card targets.

export type ValidationResult =
  | { readonly ok: true; readonly data: GameData }
  | { readonly ok: false; readonly errors: readonly string[] };

/** Design section 2: 36 spaces, numbered 0 to 35. */
const BOARD_SPACES = 36;
/** Design sections 3.5 and 3.6: 12 cards in each deck. */
const DECK_CARDS = 12;
/** Rent levels 0 (empty lot) to 4 (hotel). */
const RENT_LEVELS = 5;
const MAX_BUILD_LEVEL = 4;

const DECK_IDS = ['li-xi', 'chuyen-pho'];
const CORNER_KINDS = ['start', 'traffic-jam', 'rest-stop', 'mountain-pass'];
const FEE_KINDS = ['toll', 'property-tax'];
const KEEP_BENEFITS = ['halfNextBuild', 'cancelRentOwed', 'cancelRoadDelay'];

type Obj = Record<string, unknown>;
type Check = (errors: string[], path: string, value: unknown) => void;

const isObj = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isWhole = (value: unknown): value is number => Number.isInteger(value);

function show(value: unknown): string {
  if (value === null || typeof value !== 'object') return String(value);
  return Array.isArray(value) ? 'a list' : 'an object';
}

/** Whole number of tr, 0 or more. */
const money: Check = (errors, path, value) => {
  if (!isWhole(value) || value < 0) {
    errors.push(`${path} must be a whole number of tr, 0 or more; found ${show(value)}`);
  }
};

const count =
  (min: number): Check =>
  (errors, path, value) => {
    if (!isWhole(value) || value < min) {
      errors.push(`${path} must be a whole number, ${min} or more; found ${show(value)}`);
    }
  };

const percent: Check = (errors, path, value) => {
  if (!isWhole(value) || value < 0 || value > 100) {
    errors.push(`${path} must be a whole percent from 0 to 100; found ${show(value)}`);
  }
};

const positiveNumber: Check = (errors, path, value) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    errors.push(`${path} must be a positive number; found ${show(value)}`);
  }
};

const text: Check = (errors, path, value) => {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(`${path} must be a non-empty text`);
  }
};

const hexColour: Check = (errors, path, value) => {
  if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(value)) {
    errors.push(`${path} must be a hex colour such as #6FAE4E`);
  }
};

const flag: Check = (errors, path, value) => {
  if (typeof value !== 'boolean') errors.push(`${path} must be true or false`);
};

const boardSpace: Check = (errors, path, value) => {
  if (!isWhole(value) || value < 0 || value >= BOARD_SPACES) {
    errors.push(`${path} must be a space on the board (0 to ${BOARD_SPACES - 1})`);
  }
};

const buildLevel: Check = (errors, path, value) => {
  if (!isWhole(value) || value < 0 || value > MAX_BUILD_LEVEL) {
    errors.push(`${path} must be a build level from 0 to ${MAX_BUILD_LEVEL}`);
  }
};

function oneOf(allowed: readonly string[], what: string): Check {
  return (errors, path, value) => {
    if (typeof value !== 'string' || !allowed.includes(value)) {
      errors.push(`${path} "${String(value)}" is not a known ${what}`);
    }
  };
}

function groupRef(groupIds: ReadonlySet<string>): Check {
  return (errors, path, value) => {
    if (typeof value !== 'string' || !groupIds.has(value)) {
      errors.push(`${path} names unknown group "${String(value)}"`);
    }
  };
}

function groupList(groupIds: ReadonlySet<string>): Check {
  const ref = groupRef(groupIds);
  return (errors, path, value) => {
    if (!Array.isArray(value)) {
      errors.push(`${path} must be a list of groups`);
      return;
    }
    value.forEach((group, i) => ref(errors, `${path}[${i}]`, group));
  };
}

/** A list of exactly `length` entries, each checked by `item`. */
function fixedList(length: number, item: Check): Check {
  return (errors, path, value) => {
    if (!Array.isArray(value) || value.length !== length) {
      const found = Array.isArray(value) ? `${value.length} entries` : show(value);
      errors.push(`${path} must be a list of ${length} whole numbers, found ${found}`);
      return;
    }
    value.forEach((entry, i) => item(errors, `${path}[${i}]`, entry));
  };
}

/** Checks each named field of an object; reports a non-object once. */
function fields(errors: string[], path: string, value: unknown, checks: Record<string, Check>): void {
  if (!isObj(value)) {
    errors.push(`${path} must be an object`);
    return;
  }
  for (const [key, check] of Object.entries(checks)) {
    check(errors, `${path}.${key}`, value[key]);
  }
}

function checkGroups(errors: string[], groups: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(groups)) {
    errors.push('groups must be a list');
    return ids;
  }
  groups.forEach((group, i) => {
    const path = `groups[${i}]`;
    fields(errors, path, group, { id: text, city: text, colourName: text, colour: hexColour });
    if (isObj(group) && typeof group.id === 'string') {
      if (ids.has(group.id)) errors.push(`duplicate group id "${group.id}" at ${path}`);
      ids.add(group.id);
    }
  });
  return ids;
}

function checkSpace(
  errors: string[],
  path: string,
  space: unknown,
  groupIds: ReadonlySet<string>,
  namedAt: Map<string, string>,
): void {
  if (!isObj(space)) {
    errors.push(`${path} must be an object`);
    return;
  }
  const kind = space.kind;
  switch (kind) {
    case 'corner':
      fields(errors, path, space, { name: text, corner: oneOf(CORNER_KINDS, 'corner kind') });
      break;
    case 'street':
      fields(errors, path, space, {
        name: text,
        group: groupRef(groupIds),
        price: money,
        rent: fixedList(RENT_LEVELS, money),
        wholeCityRent: money,
        stallCost: money,
        floorCost: money,
        mortgage: money,
        redeem: money,
      });
      break;
    case 'station':
    case 'market':
      fields(errors, path, space, { name: text, price: money, mortgage: money, redeem: money });
      break;
    case 'fee':
      fields(errors, path, space, { name: text, fee: oneOf(FEE_KINDS, 'fee') });
      break;
    case 'deck':
      fields(errors, path, space, { name: text, deck: oneOf(DECK_IDS, 'deck') });
      break;
    default:
      errors.push(`${path}.kind "${String(kind)}" is not a known space kind`);
  }
  // Deck spaces take their name from the deck, so the Lì Xì and Chuyện Phố names repeat.
  if (kind !== 'deck' && typeof space.name === 'string' && space.name.trim() !== '') {
    const first = namedAt.get(space.name);
    if (first) errors.push(`duplicate name "${space.name}" at ${first} and ${path}`);
    else namedAt.set(space.name, path);
  }
}

function checkBoard(errors: string[], spaces: unknown, groupIds: ReadonlySet<string>): void {
  if (!Array.isArray(spaces)) {
    errors.push('spaces must be a list');
    return;
  }
  if (spaces.length !== BOARD_SPACES) {
    errors.push(`spaces must hold ${BOARD_SPACES} spaces, found ${spaces.length}`);
  }
  const namedAt = new Map<string, string>();
  spaces.forEach((space, i) => checkSpace(errors, `spaces[${i}]`, space, groupIds, namedAt));
}

function checkEffect(
  errors: string[],
  path: string,
  effect: unknown,
  groupIds: ReadonlySet<string>,
): void {
  if (!isObj(effect)) {
    errors.push(`${path} must be an object`);
    return;
  }
  const kind = effect.kind;
  switch (kind) {
    case 'collect':
    case 'collectFromOthers':
    case 'pay':
    case 'collectPerProperty':
      fields(errors, path, effect, { amount: money });
      break;
    case 'payPerBuildLevel':
      fields(errors, path, effect, { amount: money, max: money });
      break;
    case 'moveTo':
      fields(errors, path, effect, { space: boardSpace, collectSalary: flag });
      break;
    case 'moveToNextStation':
    case 'moveToChosenSpace':
      fields(errors, path, effect, { collectSalary: flag });
      break;
    case 'everyPlayerPaysPerBuildLevel':
      fields(errors, path, effect, { amount: money, groups: groupList(groupIds) });
      break;
    case 'everyPlayerPaysPerStreetAtLevel':
      fields(errors, path, effect, { level: buildLevel, amount: money });
      break;
    case 'sellOneLevel':
      break;
    case 'keep':
      fields(errors, path, effect, { benefit: oneOf(KEEP_BENEFITS, 'keep benefit') });
      break;
    default:
      errors.push(`${path}.kind "${String(kind)}" is not a known card effect kind`);
  }
}

function checkDecks(errors: string[], decks: unknown, groupIds: ReadonlySet<string>): void {
  if (!isObj(decks)) {
    errors.push('decks must be an object');
    return;
  }
  for (const deckId of DECK_IDS) {
    const path = `decks.${deckId}`;
    const cards = decks[deckId];
    if (!Array.isArray(cards)) {
      errors.push(`${path} must be a list of ${DECK_CARDS} cards`);
      continue;
    }
    if (cards.length !== DECK_CARDS) {
      errors.push(`${path} must hold ${DECK_CARDS} cards, found ${cards.length}`);
    }
    cards.forEach((card, i) =>
      fields(errors, `${path}[${i}]`, card, {
        name: text,
        effect: (errs, effectPath, effect) => checkEffect(errs, effectPath, effect, groupIds),
      }),
    );
  }
}

function checkTetRounds(errors: string[], rounds: unknown): void {
  if (!Array.isArray(rounds)) {
    errors.push('tetRounds must be a list of round numbers');
    return;
  }
  rounds.forEach((round, i) => count(1)(errors, `tetRounds[${i}]`, round));
}

const marketRule: Check = (errors, path, value) =>
  fields(errors, path, value, { percent: percent, min: money, max: money });

/** Returns the typed game data when every check passes, otherwise every problem found. */
export function validateGameData(input: unknown): ValidationResult {
  if (!isObj(input)) return { ok: false, errors: ['game data must be an object'] };

  const errors: string[] = [];
  const groupIds = checkGroups(errors, input.groups);

  count(1)(errors, 'roundCap', input.roundCap);
  money(errors, 'startingCash', input.startingCash);
  money(errors, 'salary', input.salary);
  checkTetRounds(errors, input.tetRounds);
  money(errors, 'tetBonus', input.tetBonus);
  positiveNumber(errors, 'tetRentMultiplier', input.tetRentMultiplier);
  money(errors, 'tollFee', input.tollFee);
  fields(errors, 'propertyTax', input.propertyTax, {
    perProperty: money,
    perBuildLevel: money,
    max: money,
  });
  money(errors, 'trafficJamReleaseFee', input.trafficJamReleaseFee);
  money(errors, 'passTunnelFee', input.passTunnelFee);
  fields(errors, 'auction', input.auction, { openingBidPercent: percent, minimumRaise: money });
  percent(errors, 'sellBackPercent', input.sellBackPercent);
  count(0)(errors, 'tradeProposalsPerTurn', input.tradeProposalsPerTurn);
  count(0)(errors, 'extraRollsOnDoubles', input.extraRollsOnDoubles);
  fixedList(4, money)(errors, 'stationRentByOwned', input.stationRentByOwned);
  fields(errors, 'marketRent', input.marketRent, {
    oneOwned: marketRule,
    bothOwned: marketRule,
  });
  checkBoard(errors, input.spaces, groupIds);
  checkDecks(errors, input.decks, groupIds);

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, data: input as unknown as GameData };
}
