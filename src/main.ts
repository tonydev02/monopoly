import { createStage, type Stage } from './render/index.ts';
import { mountUi } from './ui/index.ts';
import { t } from './ui/i18n.ts';
import { Demo } from './demo/demo.ts';

const ui = document.querySelector<HTMLElement>('#ui');
const canvas = document.querySelector<HTMLCanvasElement>('#stage');
if (!ui || !canvas) throw new Error('index.html is missing #ui or #stage');

const params = new URLSearchParams(location.search);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const speed = Number(params.get('speed') ?? 2);
const demoMode = params.has('demo');

// The screen first, so there is something to read while the scene builds. A game (the default) starts from the menu;
// `?demo` plays the seeded bot game on the board instead (src/demo).
const app = demoMode ? null : mountUi({ root: ui, canvas, defaultSeed: params.get('seed') ?? '', pace: params.get('pace') });
// The calendar's words follow the interface language; the stage asks for them each time it paints the calendar.
const calendarText = () => ({
  tet: t('calendarTet'),
  month: (month: number) => t('calendarMonth', { month }),
  round: (round: number) => t('calendarRound', { round }),
});
const stage: Stage = createStage(canvas, { reducedMotion, calendarText });
stage.motion.speed = Number.isFinite(speed) && speed > 0 ? speed : 1;

let demo: Demo | null = null;
if (app) {
  app.attach({
    sync: (view) => stage.table.sync(view),
    play: (event) => stage.table.play(event),
    spaceAt: (clientX, clientY) => stage.spaceAt(clientX, clientY),
    setTokenKinds: (kinds) => stage.table.setTokenKinds(kinds),
    repaint: () => stage.repaint(),
    pause: (ms) => stage.motion.wait(ms),
  });
} else {
  document.body.dataset['screen'] = 'demo';
  const seed = Number(params.get('seed') ?? 1);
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
}

// The measurement script (scripts/measure-board.mjs) and the screenshot script read the stage through this, and only when asked.
if (params.has('measure')) {
  (window as unknown as { phoPhuong: Stage & { demo: Demo | null } }).phoPhuong = { ...stage, demo };
}
