// Text about the board and the rules for the screen: what a space offers, what a card does, who a seat is. Numbers
// come from the data file and the rules' own functions; the words come from the language files.
import { levelCost, saleValue } from '../rules/build.ts';
import type { CardEffect, DeckId, GameData, Group, Space } from '../rules/game-data.ts';
import type { GameState } from '../rules/state.ts';
import { getProperty } from '../rules/state.ts';
import { format, money, t } from './i18n.ts';
import type { StringKey } from './strings/vi.ts';

/** The five build levels in rent order: empty lot, stall, two floors, four floors, hotel (game-data.ts). */
const LEVEL_KEYS = ['levelEmpty', 'levelStall', 'levelTwoFloors', 'levelFourFloors', 'levelHotel'] as const satisfies readonly StringKey[];

export function playerName(seat: number, bot: boolean): string {
  return bot ? t('botName', { n: seat + 1 }) : t('playerName', { n: seat + 1 });
}

export function levelName(level: number): string {
  return t(LEVEL_KEYS[level] ?? 'levelEmpty');
}

export function groupOf(data: GameData, id: string): Group | undefined {
  return data.groups.find((group) => group.id === id);
}

/** The name of a deck, from the deck space that draws from it. */
export function deckName(data: GameData, deck: DeckId): string {
  return data.spaces.find((space): space is Extract<Space, { kind: 'deck' }> => space.kind === 'deck' && space.deck === deck)?.name ?? deck;
}

const KEEP_KEYS: Record<'halfNextBuild' | 'cancelRentOwed' | 'cancelRoadDelay', StringKey> = {
  halfNextBuild: 'fxKeepHalfBuild',
  cancelRentOwed: 'fxKeepRent',
  cancelRoadDelay: 'fxKeepRoad',
};

/** One sentence saying what a card does, in the current language. */
export function cardEffectText(data: GameData, effect: CardEffect): string {
  switch (effect.kind) {
    case 'collect':
      return t('fxCollect', { amount: money(effect.amount) });
    case 'collectFromOthers':
      return t('fxCollectFromOthers', { amount: money(effect.amount) });
    case 'pay':
      return t('fxPay', { amount: money(effect.amount) });
    case 'payPerBuildLevel':
      return t('fxPayPerLevel', { amount: money(effect.amount), max: money(effect.max) });
    case 'moveTo':
      return t('fxMoveTo', { space: data.spaces[effect.space]?.name ?? '' });
    case 'moveToNextStation':
      return t('fxMoveNextStation');
    case 'moveToChosenSpace':
      return t('fxMoveChosen');
    case 'collectPerProperty':
      return t('fxCollectPerProperty', { amount: money(effect.amount) });
    case 'everyPlayerPaysPerBuildLevel':
      return t('fxEveryPaysPerLevel', { amount: money(effect.amount) });
    case 'everyPlayerPaysPerStreetAtLevel':
      return t('fxEveryPaysPerStreet', { amount: money(effect.amount), level: levelName(effect.level) });
    case 'sellOneLevel':
      return t('fxSellOneLevel');
    case 'keep':
      return t(KEEP_KEYS[effect.benefit]);
  }
}

export interface InfoRow {
  readonly label: string;
  readonly value: string;
}

export interface SpaceInfo {
  readonly title: string;
  readonly kicker: string;
  readonly rows: readonly InfoRow[];
  readonly notes: readonly string[];
}

/**
 * What a player reads about one space: its name, price, rent by level, build and mortgage costs, and who owns it.
 * `ownerName` gives the label of the seat that owns it.
 */
export function spaceInfo(
  data: GameData,
  state: GameState,
  index: number,
  ownerName: (seat: number) => string,
): SpaceInfo | null {
  const space = data.spaces[index];
  if (!space) return null;
  const property = getProperty(state, index);
  const rows: InfoRow[] = [];
  const notes: string[] = [];
  let kicker = '';
  switch (space.kind) {
    case 'street': {
      const group = groupOf(data, space.group);
      kicker = group ? t('tileCityLabel', { city: group.city }) : '';
      rows.push({ label: t('tilePriceLabel'), value: money(space.price) });
      space.rent.forEach((rent, level) => rows.push({ label: t('tileRentLevel', { level: levelName(level) }), value: money(rent) }));
      rows.push({ label: t('tileWholeCity'), value: money(space.wholeCityRent) });
      rows.push({ label: t('tileBuildStallLabel'), value: money(space.stallCost) });
      rows.push({ label: t('tileBuildFloorLabel'), value: money(space.floorCost) });
      if (property && property.buildLevel > 0) {
        notes.push(format(t('tileNow'), { level: levelName(property.buildLevel) }));
      }
      break;
    }
    case 'station': {
      kicker = t('kindStation');
      rows.push({ label: t('tilePriceLabel'), value: money(space.price) });
      data.stationRentByOwned.forEach((rent, count) => rows.push({ label: t('tileStationRent', { n: count + 1 }), value: money(rent) }));
      break;
    }
    case 'market': {
      kicker = t('kindMarket');
      rows.push({ label: t('tilePriceLabel'), value: money(space.price) });
      const one = data.marketRent.oneOwned;
      const both = data.marketRent.bothOwned;
      rows.push({
        label: t('tileMarketOne'),
        value: format(t('tileMarketRent'), { percent: one.percent, min: money(one.min), max: money(one.max) }),
      });
      rows.push({
        label: t('tileMarketBoth'),
        value: format(t('tileMarketRent'), { percent: both.percent, min: money(both.min), max: money(both.max) }),
      });
      break;
    }
    case 'fee': {
      kicker = t('kindFee');
      notes.push(
        space.fee === 'toll'
          ? t('tileTollNote', { amount: money(data.tollFee) })
          : format(t('tileTaxNote'), {
              perProperty: money(data.propertyTax.perProperty),
              perLevel: money(data.propertyTax.perBuildLevel),
              max: money(data.propertyTax.max),
            }),
      );
      break;
    }
    case 'deck':
      kicker = t('kindDeck');
      notes.push(t('tileDeckNote'));
      break;
    case 'corner':
      kicker = t('tileCorner');
      break;
  }
  if (space.kind === 'street' || space.kind === 'station' || space.kind === 'market') {
    rows.push({ label: t('tileOwnerLabel'), value: property?.owner === null || !property ? t('tileNoOwner') : ownerName(property.owner) });
    rows.push({ label: t('tileMortgageLabel'), value: money(space.mortgage) });
    rows.push({ label: t('tileRedeemLabel'), value: money(space.redeem) });
    if (property?.mortgaged) notes.push(t('tileMortgaged'));
  }
  return { title: space.name, kicker, rows, notes };
}

/** The price and the mortgage and redeem values of a street, station or market; null for any other space. */
export function propertyOf(data: GameData, index: number): { readonly name: string; readonly price: number; readonly mortgage: number; readonly redeem: number } | null {
  const space = data.spaces[index];
  if (space?.kind !== 'street' && space?.kind !== 'station' && space?.kind !== 'market') return null;
  return { name: space.name, price: space.price, mortgage: space.mortgage, redeem: space.redeem };
}

/** The cost of the next build level on a street, or null when it cannot be built on. */
export function nextBuildCost(data: GameData, state: GameState, index: number): number | null {
  const space = data.spaces[index];
  const property = getProperty(state, index);
  if (space?.kind !== 'street' || !property) return null;
  return levelCost(space, property.buildLevel + 1);
}

/** The refund for selling the top level of a street, or null when it has no building. */
export function sellRefund(data: GameData, state: GameState, index: number): number | null {
  const space = data.spaces[index];
  const property = getProperty(state, index);
  if (space?.kind !== 'street' || !property || property.buildLevel < 1) return null;
  return saleValue(data, space, property.buildLevel);
}
