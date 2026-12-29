#!/usr/bin/env node
// The dock check, run by `npm run e2e` (check name "dock") or on its own: four whole games are played through the screen,
// with the person's seats driven by the test and the bots at `?pace=skip`. At every step two invariants are checked:
//   1. On a person's turn, within 3 s the action dock has an enabled button, or an open dialog that can be closed or
//      answered. A dock with no enabled button shows one line saying what the game waits for.
//   2. During a bot's turn the action dock is never shorter than its resting height (measured on the person's first
//      turn with the roll button), so the layout does not jump when the buttons go.
// Each dialog kind that can be closed is closed once with Escape and once with its × (the first two times it appears);
// after a close on the person's turn the dock must offer a way forward. A dialog that must be answered (the trade
// handoff, a trade answer) refuses Escape and must keep an enabled control.
//
// Usage: node scripts/dock-e2e.mjs [--out DIR]

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { random } from './play-e2e.mjs';

const root = resolve(import.meta.dirname, '..');
const VIEWPORT = { width: 1440, height: 900 };
const WINDOW_MS = 3000;
const GAME_LIMIT_MS = 12 * 60 * 1000;
const BUSINESS_KEYS = ['manual-build', 'manual-sell', 'manual-mortgage', 'manual-redeem', 'manual-trade'];
const MAX_VIOLATIONS = 20;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The four games. `seats` says which seat is a person; the bots offer trades in the games that include one. */
export const DOCK_GAMES = [
  { name: 'bots-4-a', seed: 5, seats: ['person', 'bot', 'bot', 'bot'], expectOffer: true },
  { name: 'bots-4-b', seed: 21, seats: ['person', 'bot', 'bot', 'bot'], expectOffer: false },
  { name: 'bots-2', seed: 7, seats: ['person', 'bot'], expectOffer: false },
  { name: 'humans-2', seed: 11, seats: ['person', 'person'], expectOffer: false },
];

/** What the page shows now: the dialog, the enabled dock controls, the dock's height and line, and who is waited for. */
function snapshot(page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('dialog[open]');
    const close = dialog?.querySelector('.dialog-close');
    const closable = Boolean(close && !close.hidden);
    const dialogControls = dialog
      ? [...dialog.querySelectorAll('button:not([disabled]):not(.dialog-close), input:not([disabled]), select:not([disabled])')].filter(
          (node) => node.getClientRects().length > 0,
        ).length
      : 0;
    const dock = document.querySelector('.action-dock');
    return {
      dialog: dialog?.dataset.dialog ?? null,
      closable,
      dialogControls,
      dock: [...document.querySelectorAll('.action-dock button:not([disabled])')].map((node) => node.dataset.focusKey ?? ''),
      dockHeight: dock ? dock.getBoundingClientRect().height : 0,
      dockNote: document.querySelector('.action-dock .dock-note')?.textContent?.trim() ?? '',
      waits: document.querySelector('.turn-banner')?.dataset.waits ?? null,
      banner: document.querySelector('.turn-banner .status')?.textContent ?? '',
    };
  });
}

/** True when a person can go on from this snapshot: a live control in the dock, or a dialog with something to press. */
const usable = (s) => s.dock.length > 0 || (s.dialog !== null && (s.closable || s.dialogControls > 0));

async function until(page, test, ms = WINDOW_MS) {
  const end = Date.now() + ms;
  for (;;) {
    const current = await snapshot(page);
    if (test(current)) return current;
    if (Date.now() >= end) return null;
    await sleep(100);
  }
}

/** Closes the open dialog with Escape or with its × button. */
async function closeDialog(page, method) {
  if (method === 'escape') await page.keyboard.press('Escape');
  else await page.locator('dialog[open] .dialog-close').click({ timeout: 3000 });
}

/** Presses one enabled control in the open dialog. Returns false when there is none. */
async function answerDialog(page, rand) {
  const keys = await page.$$eval('dialog[open] button:not([disabled]):not(.dialog-close)', (nodes) => nodes.map((node) => node.dataset.focusKey ?? ''));
  if (keys.length === 0) return false;
  const key = keys[Math.floor(rand() * keys.length)];
  await page.locator(`dialog[open] [data-focus-key="${key}"]`).first().click({ timeout: 3000 });
  return true;
}

/** Presses one enabled control in the dock: a business step now and then, the turn's main button when there is one. */
async function pressDock(page, rand, keys) {
  const business = keys.filter((key) => BUSINESS_KEYS.includes(key));
  let key;
  if (business.length > 0 && rand() < 0.15) key = business[Math.floor(rand() * business.length)];
  else if (keys.includes('roll') && rand() < 0.7) key = 'roll';
  else if (keys.includes('end-turn') && rand() < 0.7) key = 'end-turn';
  else key = keys[Math.floor(rand() * keys.length)];
  await page.locator(`.action-dock [data-focus-key="${key}"]`).first().click({ timeout: 3000 });
}

async function playDockGame(browser, url, out, game) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/GL Driver Message/.test(message.text())) pageErrors.push(`console: ${message.text()}`);
  });
  const rand = random(game.seed);
  const violations = [];
  // A stuck state stops the game and is always kept; the other violations are kept up to a cap, as a bot turn repeats.
  const report = (text, stops = false) => {
    if (stops) fatal = true;
    if (stops || violations.length < MAX_VIOLATIONS) violations.push(text);
  };
  const closes = {};
  const refusals = {};
  const dialogKinds = new Set();
  let handoffs = 0;
  let lastDialog = null;
  let resting = null;
  let botMin = null;
  let botTurns = 0;
  let personTurns = 0;
  let steps = 0;
  let ended = false;
  const started = Date.now();
  let fatal = false;

  try {
    await page.goto(`${url}/?pace=skip`, { waitUntil: 'load' });
    await page.getByRole('radio', { name: String(game.seats.length), exact: true }).check();
    for (const [i, kind] of game.seats.entries()) {
      await page.locator(`input[name="seat-${i}-kind"][value="${kind === 'bot' ? 'bot' : 'person'}"]`).check();
    }
    await page.fill('#seed', String(game.seed));
    await page.getByRole('button', { name: 'Bắt đầu chơi' }).click();
    await page.waitForSelector('.game-screen');

    while (!ended && !fatal && Date.now() - started < GAME_LIMIT_MS) {
      steps += 1;
      const s = await snapshot(page);
      if (s.waits === 'end' || s.dialog === 'end') {
        // The end screen has one control, and it is its own: Escape must not close it, or nothing is left on screen.
        if (s.dialog === 'end') {
          await page.keyboard.press('Escape');
          await sleep(150);
          await page.keyboard.press('Escape');
          await sleep(150);
          const still = await snapshot(page);
          if (still.dialog !== 'end') report(`the end screen closed on Escape; the screen has ${still.dock.length} enabled dock buttons and dialog ${still.dialog}`, true);
          else refusals.end = (refusals.end ?? 0) + 2;
        }
        ended = true;
        break;
      }
      if (s.dialog) {
        dialogKinds.add(s.dialog);
        if (s.dialog !== lastDialog && s.dialog === 'handoff') handoffs += 1;
      }
      lastDialog = s.dialog;
      if (s.dock.length === 0 && s.dockNote === '') report(`step ${steps}: nothing to press in the dock and no line saying why (waits ${s.waits}, dialog ${s.dialog})`);

      if (s.waits === 'bot') {
        botTurns += 1;
        if (resting !== null) {
          botMin = botMin === null ? s.dockHeight : Math.min(botMin, s.dockHeight);
          if (s.dockHeight < resting - 0.5) {
            report(`step ${steps}: the dock is ${s.dockHeight.toFixed(0)} px on a bot's turn, below its resting ${resting.toFixed(0)} px (${s.banner})`);
          }
        }
      } else if (s.waits === 'person') {
        personTurns += 1;
        if (resting === null && s.dialog === null && s.dock.includes('roll')) resting = s.dockHeight;
      }

      if (s.dialog !== null && !s.closable) {
        // A dialog that must be answered: Escape does nothing, and it keeps an enabled control.
        await page.keyboard.press('Escape');
        await sleep(120);
        const still = await snapshot(page);
        if (still.dialog !== s.dialog) report(`step ${steps}: ${s.dialog} closed on Escape although it must be answered`, true);
        else refusals[s.dialog] = (refusals[s.dialog] ?? 0) + 1;
        if (!(await answerDialog(page, rand))) {
          report(`step ${steps}: ${s.dialog} has nothing to press (${s.banner})`, true);
        }
        continue;
      }

      if (s.dialog !== null) {
        // A dialog that can be closed: the first two times each kind appears, close it with Escape, then with ×.
        const count = closes[s.dialog] ?? { escape: 0, cross: 0 };
        closes[s.dialog] = count;
        const total = count.escape + count.cross;
        if (total < 2) {
          const method = total === 0 ? 'escape' : 'cross';
          count[method] += 1;
          await closeDialog(page, method);
          if (s.waits === 'person') {
            const after = await until(page, (now) => now.dock.length > 0);
            if (!after) {
              report(`step ${steps}: after closing ${s.dialog} with ${method === 'escape' ? 'Escape' : '×'}, no button in the dock is enabled (${s.banner})`, true);
            }
          }
          continue;
        }
        if (!(await answerDialog(page, rand))) {
          await closeDialog(page, 'escape');
          if (s.waits === 'person' && !(await until(page, (now) => now.dock.length > 0))) {
            report(`step ${steps}: after closing ${s.dialog} with Escape, no button in the dock is enabled (${s.banner})`, true);
          }
        }
        continue;
      }

      if (s.waits === 'person') {
        const live = await until(page, usable);
        if (!live) {
          report(`step ${steps}: a person's turn with nothing to press for ${WINDOW_MS / 1000} s (${s.banner})`, true);
          break;
        }
        if (live.dock.length > 0) await pressDock(page, rand, live.dock).catch(() => {});
        continue;
      }
      await sleep(100);
    }
    if (!ended && !fatal) report(`the game did not end within ${GAME_LIMIT_MS / 60000} minutes`, true);
    pageErrors.forEach(report);
    if (violations.length > 0) await page.screenshot({ path: join(out, `dock-${game.name}.png`) });
  } finally {
    await context.close();
  }
  return {
    name: game.name,
    seed: game.seed,
    seats: game.seats.length,
    ended,
    steps,
    personTurns,
    botTurns,
    restingHeight: resting === null ? null : Math.round(resting),
    botDockMinHeight: botMin === null ? null : Math.round(botMin),
    handoffs,
    closes,
    refusals,
    dialogKinds: [...dialogKinds].sort(),
    violations,
  };
}

/** The dock check: plays the four games and returns { ok, games, violations }. */
export async function dockCheck(browser, url, out, only = DOCK_GAMES) {
  mkdirSync(out, { recursive: true });
  const games = [];
  for (const game of only) games.push(await playDockGame(browser, url, out, game));
  const violations = games.flatMap((g) => g.violations.map((v) => `${g.name}: ${v}`));
  const offers = games.filter((g) => only.find((game) => game.name === g.name)?.expectOffer).reduce((sum, g) => sum + g.handoffs, 0);
  if (offers === 0) violations.push('no bot offered a trade to the person in the game that should have one');
  const escapes = games.reduce((sum, g) => sum + Object.values(g.closes).reduce((n, c) => n + c.escape, 0), 0);
  const crosses = games.reduce((sum, g) => sum + Object.values(g.closes).reduce((n, c) => n + c.cross, 0), 0);
  if (escapes === 0 || crosses === 0) violations.push('no dialog was closed with both Escape and ×');
  return { ok: violations.length === 0 && games.every((g) => g.ended), games, violations: violations.slice(0, MAX_VIOLATIONS) };
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/pho-e2e' }, only: { type: 'string' } } });
  const out = resolve(values.out);
  const games = values.only ? DOCK_GAMES.filter((game) => values.only.split(',').includes(game.name)) : DOCK_GAMES;
  const server = await createServer({ root, logLevel: 'warn', server: { port: 4182, strictPort: true, host: '127.0.0.1' } });
  await server.listen();
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const result = await dockCheck(browser, 'http://127.0.0.1:4182', out, games);
    writeFileSync(join(out, 'dock-results.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } finally {
    await browser.close();
    await server.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
