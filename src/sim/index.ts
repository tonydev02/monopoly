// Headless simulator: plays bot-vs-bot games on the rules module and reports balance (design section 4).
// `npm run sim` prints the report for GAME_COUNT games; see run.ts.
import { GAME_DATA, type GameData } from '../rules/game-data.ts';
import { playGame, type GameSummary } from './game.ts';

export { buildReport, renderReport, returnOnInvestment, TARGETS, within, type Report } from './report.ts';
export { chooseBotAction } from './bot.ts';
export { playGame, type GameSummary } from './game.ts';

/** The number of games in the report that `npm run sim` prints. */
export const GAME_COUNT = 10_000;

/** The fixed seed list: seeds 1 to `count`. The same list always gives the same games and report. */
export function seedList(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

/** Plays every seed in one thread, in the order given. */
export function simulate(seeds: readonly number[], data: GameData = GAME_DATA): GameSummary[] {
  return seeds.map((seed) => playGame(data, seed));
}
