import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildReport, renderReport, seedList, simulate, within, type GameSummary } from './index.ts';

describe('the simulator', () => {
  it('plays games to their end: the bot never picks an action the rules refuse', () => {
    // playGame throws on a refused action or a game that does not end, so a clean run is the check.
    const games = simulate(seedList(12));
    expect(games).toHaveLength(12);
    for (const game of games) {
      expect(['last-standing', 'round-cap']).toContain(game.endedBy);
      expect(game.pastCap).toBe(false);
      expect(game.turns).toBeGreaterThan(0);
    }
  });

  it('gives the same report for the same seed list', () => {
    const first = renderReport(buildReport(simulate(seedList(20)), GAME_DATA), 'test');
    const second = renderReport(buildReport(simulate(seedList(20)), GAME_DATA), 'test');
    expect(second).toBe(first);
  });

  it('books rent and money only on property, and never a negative spend', () => {
    for (const game of simulate(seedList(20))) {
      GAME_DATA.spaces.forEach((_, space) => {
        if (!game.owned[space]) {
          expect(game.rent[space]).toBe(0);
          expect(game.invested[space]).toBe(0);
        }
        expect(game.rent[space]).toBeGreaterThanOrEqual(0);
        expect(game.invested[space]).toBeGreaterThanOrEqual(0);
      });
    }
  });
});

describe('the report verdicts', () => {
  it('counts a value on the edge of a target as inside, and one past it as outside', () => {
    expect(within(100, [100, 140])).toBe(true);
    expect(within(140, [100, 140])).toBe(true);
    expect(within(140.01, [100, 140])).toBe(false);
    expect(within(99.99, [100, 140])).toBe(false);
    expect(within(null, [0.8, 1.25])).toBe(false);
    expect(within(Number.NaN, [0.8, 1.25])).toBe(false);
  });

  it('marks the seat measure outside when one seat takes every win', () => {
    const summaries: GameSummary[] = seedList(8).map((seed) => ({
      seed,
      turns: 120,
      rounds: 30,
      endedBy: 'last-standing',
      winnerSeat: 0,
      firstOutRound: 12,
      pastCap: false,
      rent: GAME_DATA.spaces.map(() => 0),
      invested: GAME_DATA.spaces.map(() => 0),
      owned: GAME_DATA.spaces.map(() => false),
    }));
    const report = buildReport(summaries, GAME_DATA);
    const seats = report.verdicts.find((verdict) => verdict.measure === 'Win rate by seat');
    expect(seats?.inside).toBe(false);
    expect(report.knockoutShare).toBe(1);
  });
});
