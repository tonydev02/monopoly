// `npm run sim`: plays the fixed seed list in parallel worker threads and prints the balance report.
// Results are merged in seed order, so the report does not depend on how many threads ran.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { GAME_DATA } from '../rules/game-data.ts';
import { buildReport, GAME_COUNT, renderReport, seedList, simulate, type GameSummary } from './index.ts';

interface WorkerInput {
  readonly seeds: readonly number[];
}

function playInWorker(seeds: number[]): Promise<GameSummary[]> {
  return new Promise((resolve, reject) => {
    const input: WorkerInput = { seeds };
    const worker = new Worker(new URL(import.meta.url), { workerData: input });
    worker.once('message', (summaries: GameSummary[]) => resolve(summaries));
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`a simulation thread stopped with code ${code}`));
    });
  });
}

async function main(): Promise<void> {
  const count = gameCountFromArgs(process.argv.slice(2));
  const seeds = seedList(count);
  const threads = Math.max(1, Math.min(availableParallelism(), seeds.length));
  const started = Date.now();
  const shares = Array.from({ length: threads }, (_, thread) => seeds.filter((_, index) => index % threads === thread));
  const parts = await Promise.all(shares.map((share) => playInWorker([...share])));
  const summaries = parts.flat().sort((a, b) => a.seed - b.seed);
  const report = buildReport(summaries, GAME_DATA);
  const seedNote = `Seeds 1 to ${count}, the same list every run.`;
  process.stdout.write(renderReport(report, seedNote));
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  process.stderr.write(`simulated ${count} games on ${threads} threads in ${seconds} s\n`);
  // A measure outside its target fails the run, so CI can gate on the balance (design section 4).
  const outside = report.verdicts.filter((verdict) => !verdict.inside).map((verdict) => verdict.measure);
  if (outside.length > 0) {
    process.stderr.write(`outside target: ${outside.join('; ')}\n`);
    process.exitCode = 1;
  }
}

/** `--games N` plays fewer games for a quick look; the report itself is for the full count. */
function gameCountFromArgs(args: readonly string[]): number {
  const flag = args.indexOf('--games');
  if (flag === -1) return GAME_COUNT;
  const value = Number(args[flag + 1]);
  if (!Number.isInteger(value) || value < 1) throw new RangeError('--games takes a whole number of at least 1');
  return value;
}

if (isMainThread) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
} else {
  const { seeds } = workerData as WorkerInput;
  parentPort?.postMessage(simulate(seeds));
}
