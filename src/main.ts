import { createStage, type Stage } from './render/index.ts';
import { mountUi } from './ui/index.ts';
import { Demo, demoStart } from './demo/demo.ts';
import { viewOf } from './demo/events.ts';
import { GAME_DATA } from './rules/game-data.ts';

const ui = document.querySelector<HTMLElement>('#ui');
const canvas = document.querySelector<HTMLCanvasElement>('#stage');
if (!ui || !canvas) throw new Error('index.html is missing #ui or #stage');

const params = new URLSearchParams(location.search);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const seed = Number(params.get('seed') ?? 1);
const speed = Number(params.get('speed') ?? 2);

// HTML first, so there is something to read while the scene builds.
mountUi(ui);
const stage = createStage(canvas, { reducedMotion });
stage.motion.speed = Number.isFinite(speed) && speed > 0 ? speed : 1;

/** The demo (`?demo`): a seeded bot-vs-bot game, played on the table from the start to its end. */
let demo: Demo | null = null;
if (params.has('demo')) {
  const status = document.createElement('p');
  status.className = 'status';
  status.setAttribute('aria-live', 'polite');
  ui.append(status);
  demo = new Demo(stage.table, stage.motion, seed, (text) => {
    status.textContent = text;
  });
  // `?skipTo=N` first plays the game to the start of round N without animation (for a quick look mid-game).
  const skipTo = Number(params.get('skipTo') ?? 0);
  if (skipTo > 1) demo.fastForward(skipTo);
  void demo.playToEnd();
} else {
  // The start position: every token on Khởi Hành, the dice at rest.
  stage.table.sync(viewOf(GAME_DATA, demoStart(seed)));
}

// The measurement script (scripts/measure-board.mjs) and the screenshot script read the stage through this, and only when asked.
if (params.has('measure')) {
  (window as unknown as { phoPhuong: Stage & { demo: Demo | null } }).phoPhuong = { ...stage, demo };
}
