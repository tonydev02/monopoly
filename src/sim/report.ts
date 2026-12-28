// The balance report: turns game summaries into the seven measures of design section 4, each marked
// inside or outside its target. The targets are copied from monopoly/artifact:game-design.html, section 4.
import type { GameData } from '../rules/game-data.ts';
import { cityStreets } from '../rules/city.ts';
import { PLAYER_COUNT, type GameSummary } from './game.ts';

export const TARGETS = {
  medianTurns: [100, 140],
  longGameTurns: 200,
  longGameShare: 0.9,
  seatShare: [0.22, 0.28],
  cityRoi: [0.8, 1.25],
  stationMarketRoi: [0.6, 1.0],
  capShareMax: 0.05,
  runawayMax: 0,
  earlyOutRound: 10,
  earlyOutShareMax: 0.05,
} as const;

export interface Verdict {
  readonly measure: string;
  readonly target: string;
  readonly result: string;
  readonly inside: boolean;
}

export interface GroupRow {
  readonly city: string;
  readonly roi: number | null;
  readonly relative: number | null;
  readonly inside: boolean;
}

export interface Report {
  readonly games: number;
  readonly verdicts: readonly Verdict[];
  readonly knockoutShare: number;
  readonly groups: readonly GroupRow[];
  readonly streetAverage: number | null;
  readonly stationMarket: { readonly roi: number | null; readonly relative: number | null; readonly inside: boolean };
  readonly seatShares: readonly number[];
  readonly medianTurns: number;
  readonly medianRounds: number;
}

/** True when the value lies in [low, high]; a value that is not a number is outside. */
export function within(value: number | null, [low, high]: readonly [number, number]): boolean {
  return value !== null && Number.isFinite(value) && value >= low && value <= high;
}

function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * Return on investment for a set of spaces, per game: rent charged on them over money put into them,
 * averaged over the games in which a player owned any of them (design section 4).
 */
export function returnOnInvestment(summaries: readonly GameSummary[], spaces: readonly number[]): number | null {
  const perGame = summaries.flatMap((game) => {
    if (!spaces.some((space) => game.owned[space])) return [];
    const rent = spaces.reduce((sum, space) => sum + (game.rent[space] ?? 0), 0);
    const invested = spaces.reduce((sum, space) => sum + (game.invested[space] ?? 0), 0);
    return invested > 0 ? [rent / invested] : [];
  });
  return mean(perGame);
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function ratio(value: number | null): string {
  return value === null || !Number.isFinite(value) ? 'n/a' : value.toFixed(2);
}

export function buildReport(summaries: readonly GameSummary[], data: GameData): Report {
  const games = summaries.length;
  if (games === 0) throw new RangeError('a report needs at least one game');
  const share = (count: number) => count / games;

  const turns = summaries.map((game) => game.turns);
  const medianTurns = median(turns);
  const medianRounds = median(summaries.map((game) => game.rounds));
  const medianCheck = within(medianTurns, TARGETS.medianTurns);
  const longGameShare = share(turns.filter((count) => count <= TARGETS.longGameTurns).length);

  const seatShares = Array.from({ length: PLAYER_COUNT }, (_, seat) =>
    share(summaries.filter((game) => game.winnerSeat === seat).length),
  );
  const seatCheck = seatShares.every((value) => within(value, TARGETS.seatShare));

  const cityRois = data.groups.map((group) => returnOnInvestment(summaries, cityStreets(data, group.id)));
  const streetAverage = cityRois.every((roi) => roi !== null) ? mean(cityRois.flatMap((roi) => (roi === null ? [] : [roi]))) : null;
  const groupRows: GroupRow[] = data.groups.map((group, index) => {
    const roi = cityRois[index] ?? null;
    const relative = roi !== null && streetAverage ? roi / streetAverage : null;
    return { city: group.city, roi, relative, inside: within(relative, TARGETS.cityRoi) };
  });
  const cityCheck = groupRows.every((row) => row.inside);

  const stationMarketSpaces = data.spaces.flatMap((entry, space) =>
    entry.kind === 'station' || entry.kind === 'market' ? [space] : [],
  );
  const stationMarketRoi = returnOnInvestment(summaries, stationMarketSpaces);
  const stationMarketRelative = stationMarketRoi !== null && streetAverage ? stationMarketRoi / streetAverage : null;
  const stationMarketCheck = within(stationMarketRelative, TARGETS.stationMarketRoi);

  const knockouts = summaries.filter((game) => game.endedBy === 'last-standing').length;
  const runaway = summaries.filter((game) => game.pastCap).length;
  const capShare = share(summaries.filter((game) => game.endedBy === 'round-cap').length);
  const neverEndCheck = runaway <= TARGETS.runawayMax && capShare <= TARGETS.capShareMax;

  const earlyOut = share(
    summaries.filter((game) => game.firstOutRound !== null && game.firstOutRound < TARGETS.earlyOutRound).length,
  );
  const earlyOutCheck = earlyOut <= TARGETS.earlyOutShareMax;

  const verdicts: Verdict[] = [
    {
      measure: 'Game length, median',
      target: '100 to 140 turns',
      result: `${medianTurns} turns (${medianRounds} rounds)`,
      inside: medianCheck,
    },
    {
      measure: 'Game length, 9 games in 10',
      target: 'at most 200 turns',
      result: `${percent(longGameShare)} of games at most 200 turns`,
      inside: longGameShare >= TARGETS.longGameShare,
    },
    {
      measure: 'Win rate by seat',
      target: 'every seat 22% to 28%',
      result: seatShares.map((value, seat) => `seat ${seat + 1} ${percent(value)}`).join(', '),
      inside: seatCheck,
    },
    {
      measure: 'Return on investment per city group',
      target: 'each 0.8 to 1.25 times the average of the eight',
      result: groupRows.map((row) => `${row.city} ${ratio(row.relative)}`).join(', '),
      inside: cityCheck,
    },
    {
      measure: 'Return on investment, stations and markets',
      target: '0.6 to 1.0 times the street average',
      result: `${ratio(stationMarketRelative)} times the street average`,
      inside: stationMarketCheck,
    },
    {
      measure: 'Games that never end',
      target: '0% run past round 60; at most 5% reach the cap',
      result: `${runaway} run past round 60; ${percent(capShare)} reach the cap`,
      inside: neverEndCheck,
    },
    {
      measure: 'First player out',
      target: 'not before round 10 in 95% of games',
      result: `${percent(earlyOut)} of games have a player out before round 10`,
      inside: earlyOutCheck,
    },
  ];

  return {
    games,
    verdicts,
    knockoutShare: share(knockouts),
    groups: groupRows,
    streetAverage,
    stationMarket: { roi: stationMarketRoi, relative: stationMarketRelative, inside: stationMarketCheck },
    seatShares,
    medianTurns,
    medianRounds,
  };
}

/** Markdown for the report, with the verdict of each measure and the per-city figures. */
export function renderReport(report: Report, seedNote: string): string {
  const outside = report.verdicts.filter((verdict) => !verdict.inside).length;
  const lines = [
    outside === 0
      ? '# Baseline bot: every measure is inside its target'
      : `# Baseline bot: ${outside} of ${report.verdicts.length} measures are outside their targets`,
    '',
    `${report.games} four-player games, all seats bots. ${seedNote}`,
    '',
    '| Measure | Target | Result | Verdict |',
    '| --- | --- | --- | --- |',
    ...report.verdicts.map(
      (verdict) => `| ${verdict.measure} | ${verdict.target} | ${verdict.result} | ${verdict.inside ? 'inside' : 'outside'} |`,
    ),
    '',
    `Games ending by knockout (last player standing): ${percent(report.knockoutShare)}. The rest reach the round-60 cap.`,
    '',
    '## Return on investment per city group',
    '',
    `Return is rent charged per tr invested, averaged over the games in which the group was owned. Street average (mean of the eight cities): ${ratio(report.streetAverage)}.`,
    '',
    '| City | Return | Times the street average | Verdict |',
    '| --- | --- | --- | --- |',
    ...report.groups.map(
      (row) => `| ${row.city} | ${ratio(row.roi)} | ${ratio(row.relative)} | ${row.inside ? 'inside' : 'outside'} |`,
    ),
    `| Stations and markets | ${ratio(report.stationMarket.roi)} | ${ratio(report.stationMarket.relative)} | ${report.stationMarket.inside ? 'inside' : 'outside'} |`,
    '',
    '## How it was measured',
    '',
    '- Seat is play order: seat 1 plays first. A turn counts once, when it starts.',
    '- Rent is what the rules charge on landing (rule 1.4). Rent that a kept card cancels later is still counted.',
    '- Money in a property is its purchase, build and redemption cost, less sale and mortgage money received. Cash paid in trades is not counted.',
    '- Stations and markets are pooled into one return. Market rent is read from the visitor\'s cash after the action.',
  ];
  return lines.join('\n');
}
