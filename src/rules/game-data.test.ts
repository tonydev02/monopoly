import { describe, expect, it } from 'vitest';
import { GAME_DATA, type Space } from './game-data.ts';

// These check the data file against totals and numbers stated in the design
// (monopoly/artifact:game-design.html, sections 2 and 3), not against itself.

const ofKind = (kind: Space['kind']) => GAME_DATA.spaces.filter((space) => space.kind === kind);

describe('the game data file', () => {
  it('ends the game after round 60', () => {
    expect(GAME_DATA.roundCap).toBe(60);
  });

  it('has 36 spaces: 20 streets, 4 stations, 2 markets, 4 corners, 2 fees and 4 deck spaces', () => {
    expect(GAME_DATA.spaces).toHaveLength(36);
    expect(ofKind('street')).toHaveLength(20);
    expect(ofKind('station')).toHaveLength(4);
    expect(ofKind('market')).toHaveLength(2);
    expect(ofKind('corner')).toHaveLength(4);
    expect(ofKind('fee')).toHaveLength(2);
    expect(ofKind('deck')).toHaveLength(4);
  });

  it('puts the four corners at 0, 9, 18 and 27', () => {
    const corners = GAME_DATA.spaces
      .map((space, index) => (space.kind === 'corner' ? index : -1))
      .filter((index) => index >= 0);
    expect(corners).toEqual([0, 9, 18, 27]);
  });

  it('prices the 20 streets at 5,160 and the whole board at 6,260', () => {
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
    const streetTotal = sum(ofKind('street').map((space) => (space.kind === 'street' ? space.price : 0)));
    const stationTotal = sum(ofKind('station').map((space) => (space.kind === 'station' ? space.price : 0)));
    const marketTotal = sum(ofKind('market').map((space) => (space.kind === 'market' ? space.price : 0)));
    expect(streetTotal).toBe(5160);
    expect(streetTotal + stationTotal + marketTotal).toBe(6260);
  });

  it('has eight city groups, each with streets on the board', () => {
    expect(GAME_DATA.groups).toHaveLength(8);
    for (const group of GAME_DATA.groups) {
      const streets = ofKind('street').filter((space) => space.kind === 'street' && space.group === group.id);
      expect(streets.length, group.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('holds the design numbers', () => {
    expect(GAME_DATA.startingCash).toBe(1500);
    expect(GAME_DATA.salary).toBe(150);
    expect(GAME_DATA.tetRounds).toEqual([12, 24, 36, 48, 60]);
    expect(GAME_DATA.tetBonus).toBe(95);
    expect(GAME_DATA.tetRentMultiplier).toBe(1.5);
    expect(GAME_DATA.tollFee).toBe(50);
    expect(GAME_DATA.propertyTax).toEqual({ perProperty: 10, perBuildLevel: 10, max: 250 });
    expect(GAME_DATA.trafficJamReleaseFee).toBe(50);
    expect(GAME_DATA.passTunnelFee).toBe(50);
    expect(GAME_DATA.stationRentByOwned).toEqual([41, 96, 164, 274]);
    expect(GAME_DATA.marketRent).toEqual({
      oneOwned: { percent: 5, min: 20, max: 150 },
      bothOwned: { percent: 10, min: 40, max: 300 },
    });
    expect(GAME_DATA.auction).toEqual({ openingBidPercent: 50, minimumRaise: 10 });
    expect(GAME_DATA.tradeProposalsPerTurn).toBe(3);
    expect(GAME_DATA.extraRollsOnDoubles).toBe(1);
  });

  it('has each deck of 12 cards', () => {
    expect(GAME_DATA.decks['li-xi']).toHaveLength(12);
    expect(GAME_DATA.decks['chuyen-pho']).toHaveLength(12);
  });

  it('copies one street row from the design table exactly', () => {
    const bui = GAME_DATA.spaces[4];
    expect(bui).toEqual({
      kind: 'street',
      name: 'Đường Bùi Viện',
      group: 'sai-gon',
      price: 340,
      rent: [75, 254, 761, 1523, 2329],
      wholeCityRent: 164,
      stallCost: 58,
      floorCost: 122,
      mortgage: 170,
      redeem: 204,
    });
  });
});
