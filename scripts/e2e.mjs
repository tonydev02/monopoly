#!/usr/bin/env node
// The browser checks, run by `npm run e2e` in headless Chromium against the dev server:
//   keyboard   a whole stretch of play with the keyboard only, in English: every dialog opened and answered from the keyboard,
//              focus kept inside an open dialog and returned to its opener when it closes, and reduced motion switches
//              off the transitions
//   reload     a bot game is stopped by a reload part way through and carried on from the save; it must end in the same
//              state as the same seed played without a reload
//   tet        a bot game is played to a Tết round; the board is screenshotted at both viewports
//   game       two people played through the buttons to the end screen (scripts/play-e2e.mjs)
//   layout     four seats at 1440x900, 390x844 and 360x740: waiting to roll, a buy decision and a bot's turn each have every
//              seat, the turn line, the feed's entries and every enabled action whole inside the screen and not overlapping
//              (scripts/layout-e2e.mjs)
//   dock       four whole games with the person's seats driven by the test: a person's turn always has a live control or a
//              dialog within 3 s, the dock never shrinks on a bot's turn, and every dialog is closed with Escape and with ×
//              (scripts/dock-e2e.mjs)
// Screenshots go to the --out directory (default /tmp/pho-e2e). Any page error fails the run.
//
// Usage: node scripts/e2e.mjs [--out DIR] [--only keyboard,reload,tet,game,layout,dock]

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { playGame } from './play-e2e.mjs';
import { layoutCheck } from './layout-e2e.mjs';
import { dockCheck } from './dock-e2e.mjs';

const root = resolve(import.meta.dirname, '..');
const VIEWPORTS = {
  desktop: { name: 'desktop-1440x900', width: 1440, height: 900 },
  phone: { name: 'phone-390x844', width: 390, height: 844 },
};
const SAVE_KEY = 'pho-phuong.save';
const KEYBOARD_ROUNDS = 60;
/** Each seed is a whole game; together they reach every kind of dialog (the run reports which were reached). */
const KEYBOARD_SEEDS = [11, 21, 3, 7];
const MANUAL_KEYS = ['manual-build', 'manual-sell', 'manual-mortgage', 'manual-redeem', 'manual-trade'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  throw new Error(message);
}

/** A page with its own storage and errors collected; the errors fail the check that made them. */
async function openPage(browser, url, { viewport = VIEWPORTS.desktop, reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/GL Driver Message/.test(message.text())) errors.push(`console: ${message.text()}`);
  });
  return { context, page, errors, url };
}

/** Moves focus with Tab until a control with one of `keys` inside `scope` has focus. Returns its key, or null. */
async function tabTo(page, scope, keys, presses = 120) {
  for (let i = 0; i < presses; i++) {
    const hit = await page.evaluate(
      ({ scope, keys }) => {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return null;
        const key = active.dataset.focusKey;
        return key && keys.includes(key) && active.closest(scope) && !active.matches(':disabled') ? key : null;
      },
      { scope, keys },
    );
    if (hit) return hit;
    await page.keyboard.press('Tab');
  }
  return null;
}

async function focusedInside(page, scope) {
  return page.evaluate((scope) => !!document.activeElement?.closest(scope), scope);
}

async function describeFocus(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    return a ? `${a.tagName.toLowerCase()}[data-focus-key=${a.dataset.focusKey ?? '-'}]` : 'nothing';
  });
}

async function screenState(page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('dialog[open]');
    const round = Number(document.querySelector('.round')?.textContent.match(/\d+/)?.[0] ?? 0);
    const feedLines = [...document.querySelectorAll('.feed-list .feed-line:not(.muted) span')].map((node) => node.textContent ?? '');
    return {
      dialog: dialog?.dataset.dialog ?? null,
      round,
      actions: [...document.querySelectorAll('.actions button:not([disabled])')].map((b) => b.dataset.focusKey),
      dialogKeys: dialog ? [...dialog.querySelectorAll('button:not([disabled])')].map((b) => b.dataset.focusKey ?? '') : [],
      // The turn line (role=status) and the name of the seat whose turn it is.
      banner: document.querySelector('.turn-banner .status')?.textContent ?? '',
      current: document.querySelector(".seat[data-current='true'] h3")?.textContent ?? '',
      // Every line of the game so far (the list drops its oldest lines after 200, the count does not).
      feedCount: Number(document.querySelector('.feed')?.dataset.count ?? 0),
      rentLines: feedLines.filter((line) => / rent /.test(line)).length,
    };
  });
}

/** The answer a keyboard player gives to a dialog, by its kind. Null when the kind has no answer (the end screen). */
function answerFor(kind, keys) {
  const rows = keys.filter((k) => /-\d+$/.test(k));
  const first = (prefix) => keys.find((k) => k.startsWith(prefix));
  switch (kind) {
    case 'buy':
      return ['buy', 'decline'];
    case 'auction':
      return ['pass'];
    case 'road':
      return [first('road-')];
    case 'ride':
      return ['stay'];
    case 'choose':
    case 'sell-level':
      return [rows[0]];
    case 'debt':
      return ['auto', rows[0]];
    case 'handoff':
      return ['handoff'];
    case 'answer':
      return ['accept', 'refuse'];
    case 'card':
    case 'out':
      return ['continue'];
    case 'end':
      return [];
    default:
      return [];
  }
}

/** Plays whole games from the start menu with the keyboard only, and checks focus at each dialog. */
async function keyboardCheck(browser, url, out) {
  const dialogs = new Set();
  const runs = [];
  for (const seed of KEYBOARD_SEEDS) {
    const run = await keyboardGame(browser, url, out, seed, runs.length === 0);
    run.dialogs.forEach((kind) => dialogs.add(kind));
    runs.push({ seed, round: run.round, ended: run.ended, focusReturns: run.focusReturns, trapChecks: run.trapChecks, tetUnderReducedMotion: run.tetUnderReducedMotion ?? 'not reached', rentLines: run.rentLines });
  }
  // The feed shows rent payments: across the games at least one rent line must have been written.
  if (!runs.some((run) => run.rentLines > 0)) fail('keyboard: the feed never showed a rent payment');
  return { ok: true, dialogs: [...dialogs].sort(), runs };
}

async function keyboardGame(browser, url, out, seed, screenshot) {
  const { context, page, errors } = await openPage(browser, url, { reducedMotion: 'reduce' });
  const log = { dialogs: [], focusReturns: 0, trapChecks: 0 };
  const checkedManual = new Set();
  let tetChecked = false;
  try {
    await page.goto(`${url}/?speed=50&seed=${seed}&measure`, { waitUntil: 'load' });
    // The menu: language to English, then Start, all by Tab and Enter.
    if ((await tabTo(page, 'body', ['lang-en'])) !== 'lang-en') fail('keyboard: the English switch cannot be reached by Tab');
    await page.keyboard.press('Enter');
    // The sound switch: its label says what the next press does; two presses by keyboard put it back.
    const soundLabel = () => page.locator('[data-focus-key="sound"]').textContent();
    if ((await tabTo(page, 'body', ['sound'])) !== 'sound') fail('keyboard: the sound switch cannot be reached by Tab');
    const first = await soundLabel();
    await page.keyboard.press('Enter');
    const second = await soundLabel();
    await page.keyboard.press('Enter');
    if (first === second || (await soundLabel()) !== first) fail('keyboard: the sound switch does not toggle and back by keyboard');
    if ((await tabTo(page, 'body', ['start'])) !== 'start') fail('keyboard: Start cannot be reached by Tab');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.game-screen');
    if ((await page.evaluate(() => document.documentElement.lang)) !== 'en') fail('keyboard: the page is not in English');
    // Every label the screen shows is English: the name panel's lookup, and the close button of a dialog.
    const lookupLabel = await page.locator('.lookup .field span').first().textContent();
    if (lookupLabel !== 'Look up a space') fail(`keyboard: the name panel says "${lookupLabel}" in English`);
    const motion = await page.evaluate(() => getComputedStyle(document.querySelector('.game-head') ?? document.body).transitionDuration);
    if (motion !== '0s') fail(`keyboard: reduced motion left a transition of ${motion}`);

    for (let step = 0; step < 4000; step++) {
      const state = await screenState(page);
      if (!tetChecked && state.round >= 12) {
        // A Tết round is on: under reduced motion the lanterns and petals are not shown at all.
        const tet = await page.evaluate(() => ({ badge: !!document.querySelector('.tet-badge'), scene: window.phoPhuong?.tet.group.visible ?? null }));
        if (tet.badge) {
          tetChecked = true;
          if (tet.scene !== false) fail('keyboard: the Tết scene is shown under reduced motion');
          log.tetUnderReducedMotion = 'off';
        }
      }
      if (state.dialog === 'end') break;
      if (state.round > KEYBOARD_ROUNDS && !state.dialog) break;

      if (state.dialog) {
        // Focus stays in the dialog: Tab around it several times and check it never leaves.
        if (!(await focusedInside(page, 'dialog[open]'))) fail(`keyboard: focus is not in the ${state.dialog} dialog`);
        const closeLabel = await page.locator('dialog[open] .dialog-close').getAttribute('aria-label');
        if (closeLabel !== null && closeLabel !== 'Close') fail(`keyboard: the ${state.dialog} dialog's close button says "${closeLabel}"`);
        for (let i = 0; i < 12; i++) {
          await page.keyboard.press('Tab');
          log.trapChecks += 1;
          if (!(await focusedInside(page, 'dialog[open]'))) fail(`keyboard: Tab left the ${state.dialog} dialog (focus on ${await describeFocus(page)})`);
        }
        if (!log.dialogs.includes(state.dialog)) log.dialogs.push(state.dialog);
        const choices = answerFor(state.dialog, state.dialogKeys);
        const pick = choices.find((key) => key && state.dialogKeys.includes(key));
        if (pick) {
          if ((await tabTo(page, 'dialog[open]', [pick])) !== pick) fail(`keyboard: ${pick} cannot be reached in the ${state.dialog} dialog`);
          await page.keyboard.press('Enter');
        } else {
          // Nothing to answer with: Escape closes the dialogs that may be closed; the others must refuse it.
          await page.keyboard.press('Escape');
          if (await page.locator('dialog[open]').count()) fail(`keyboard: the ${state.dialog} dialog did not answer and cannot be closed`);
        }
        await sleep(60);
        continue;
      }

      // A manual dialog (build, sell, mortgage, redeem, trade): open from the action bar, closed with Escape; focus must return.
      const manualKey = MANUAL_KEYS.find((key) => !checkedManual.has(key) && state.actions.includes(key));
      if (manualKey) {
        checkedManual.add(manualKey);
        if ((await tabTo(page, '.actions', [manualKey])) !== manualKey) fail(`keyboard: ${manualKey} cannot be reached by Tab`);
        await page.keyboard.press('Enter');
        await page.waitForSelector('dialog[open]');
        if (!(await focusedInside(page, 'dialog[open]'))) fail(`keyboard: focus did not move into the ${manualKey} dialog`);
        await page.keyboard.press('Escape');
        await page.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
        const back = await page.evaluate(() => document.activeElement?.dataset.focusKey ?? null);
        if (back !== manualKey) {
          const after = await screenState(page);
          fail(`keyboard: focus went to ${back} after the ${manualKey} dialog closed, not back to its button (enabled after close: ${after.actions.join(',')}; round ${after.round})`);
        }
        log.focusReturns += 1;
        continue;
      }

      // The turn line names whoever is to act: "Your turn" for the person, the bot's name while a bot plays.
      if (state.banner.includes('is playing') && !state.banner.includes(state.current)) {
        fail(`keyboard: the turn line "${state.banner}" does not name ${state.current}`);
      }
      if (state.actions.includes('roll') && !state.banner.startsWith('Your turn')) fail(`keyboard: the turn line "${state.banner}" does not say it is your turn`);
      log.rentLines = Math.max(log.rentLines ?? 0, state.rentLines);

      const order = ['roll', 'end-turn', 'stay', 'auto', 'open-debt', 'open-ride', 'open-choose', 'open-sell-level', 'open-bid', 'open-offer', 'buy', 'decline', 'pass'];
      const road = state.actions.filter((k) => k.startsWith('road-'));
      const next = [...order, ...road].find((key) => state.actions.includes(key));
      if (!next) {
        await sleep(80); // a bot's turn: the screen has no control for a person yet
        continue;
      }
      if ((await tabTo(page, '.actions', [next])) !== next) fail(`keyboard: ${next} cannot be reached by Tab`);
      const before = state.feedCount;
      await page.keyboard.press('Enter');
      if (next === 'roll') {
        // The feed gains a line for the person's roll (its sentence names the dice and where the piece lands).
        // The count is every line of the game; the visible list stops growing at its cap, so it cannot be used here.
        await page.waitForFunction((count) => Number(document.querySelector('.feed')?.dataset.count ?? 0) > count, before, { timeout: 10_000 }).catch(() => {
          fail(`keyboard: the feed gained no line after a roll (seed ${seed}, round ${state.round})`);
        });
      }
    }
    const final = await screenState(page);
    const ended = final.dialog === 'end';
    if (!ended && final.round < KEYBOARD_ROUNDS) fail(`keyboard: seed ${seed} stopped at round ${final.round}, not at the end`);
    if (errors.length) fail(`keyboard: page errors: ${errors.join('; ')}`);
    if (screenshot) await page.screenshot({ path: join(out, 'keyboard-english-desktop.png') });
    return { ...log, round: final.round, ended, rentLines: Math.max(log.rentLines ?? 0, final.rentLines) };
  } finally {
    await context.close();
  }
}

/** Plays a bot game with a reload part way through, and one straight through; both must end in the same state. */
async function reloadCheck(browser, url, out) {
  // Phone width: the Continue prompt only (the full reload comparison runs at desktop width).
  const phone = await openPage(browser, url, { viewport: VIEWPORTS.phone });
  try {
    await phone.page.goto(`${url}/?speed=50`, { waitUntil: 'load' });
    await phone.page.getByRole('radio', { name: '2', exact: true }).check();
    await phone.page.locator('input[name="seat-0-kind"][value="bot"]').check();
    await phone.page.locator('input[name="seat-1-kind"][value="bot"]').check();
    await phone.page.fill('#seed', '5');
    await phone.page.getByRole('button', { name: /Bắt đầu chơi|Start game/ }).click();
    await phone.page.waitForSelector('.game-screen');
    for (let i = 0; ; i++) {
      const text = await phone.page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
      if (text && JSON.parse(text).state.round >= 2) break;
      if (i > 3000) fail('reload: the phone game did not reach round 2');
      await sleep(50);
    }
    await phone.page.reload({ waitUntil: 'load' });
    await phone.page.waitForSelector('[data-focus-key="resume"]');
    await phone.page.screenshot({ path: join(out, 'continue-prompt-phone.png') });
  } finally {
    await phone.context.close();
  }


  const seed = 5;
  const setUp = async (page) => {
    await page.goto(`${url}/?speed=50`, { waitUntil: 'load' });
    await page.getByRole('radio', { name: '2', exact: true }).check();
    await page.locator('input[name="seat-0-kind"][value="bot"]').check();
    await page.locator('input[name="seat-1-kind"][value="bot"]').check();
    await page.fill('#seed', String(seed));
    await page.getByRole('button', { name: /Bắt đầu chơi|Start game/ }).click();
    await page.waitForSelector('.game-screen');
  };
  const readSave = (page) => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  const waitForResult = async (page) => {
    for (let i = 0; i < 6000; i++) {
      const text = await readSave(page);
      if (text && JSON.parse(text).state.result !== null) return text;
      await sleep(100);
    }
    fail('reload: the game did not end');
  };

  const straight = await openPage(browser, url);
  let straightSave;
  try {
    await setUp(straight.page);
    straightSave = await waitForResult(straight.page);
    if (straight.errors.length) fail(`reload: page errors in the straight game: ${straight.errors.join('; ')}`);
  } finally {
    await straight.context.close();
  }

  const reloaded = await openPage(browser, url);
  try {
    await setUp(reloaded.page);
    // Wait for round 4, then reload while the game is still running.
    for (let i = 0; ; i++) {
      const text = await readSave(reloaded.page);
      if (text && JSON.parse(text).state.round >= 4) break;
      if (i > 3000) fail('reload: the game did not reach round 4');
      await sleep(50);
    }
    const before = JSON.parse(await readSave(reloaded.page));
    await reloaded.page.reload({ waitUntil: 'load' });
    await reloaded.page.waitForSelector('[data-focus-key="resume"]');
    await reloaded.page.screenshot({ path: join(out, 'continue-prompt-desktop.png') });
    await reloaded.page.locator('[data-focus-key="resume"]').click();
    await reloaded.page.waitForSelector('.game-screen');
    const shown = Number(((await reloaded.page.locator('.round').first().textContent()) ?? '').match(/\d+/)?.[0] ?? 0);
    if (shown < before.state.round) fail(`reload: the resumed game shows round ${shown}, the save was at round ${before.state.round}`);
    const finalSave = await waitForResult(reloaded.page);
    if (reloaded.errors.length) fail(`reload: page errors after the reload: ${reloaded.errors.join('; ')}`);
    const a = JSON.stringify(JSON.parse(straightSave).state);
    const b = JSON.stringify(JSON.parse(finalSave).state);
    if (a !== b) fail('reload: the resumed game did not end in the same state as the straight game');
    return { ok: true, seed, reloadedAtRound: before.state.round, round: JSON.parse(finalSave).state.round, identical: true };
  } finally {
    await reloaded.context.close();
  }
}

/** A bot game played to round 12, a Tết round, and screenshotted there at both viewports. */
async function tetCheck(browser, url, out) {
  const result = {};
  for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.phone]) {
    const { context, page, errors } = await openPage(browser, url, { viewport });
    try {
      // Slower than the other checks: a Tết round lasts a few bot turns, and the screenshot must fall inside it.
      await page.goto(`${url}/?speed=2`, { waitUntil: 'load' });
      await page.getByRole('radio', { name: '2', exact: true }).check();
      await page.locator('input[name="seat-0-kind"][value="bot"]').check();
      await page.locator('input[name="seat-1-kind"][value="bot"]').check();
      await page.fill('#seed', '5');
      await page.getByRole('button', { name: /Bắt đầu chơi|Start game/ }).click();
      await page.waitForSelector('.game-screen');
      await page.waitForFunction(() => document.querySelector('.tet-badge') !== null, null, { timeout: 600_000, polling: 100 });
      await sleep(400);
      if ((await page.locator('.tet-badge').count()) === 0) fail(`tet: the round ended before the screenshot at ${viewport.name}`);
      await page.screenshot({ path: join(out, `tet-${viewport.name}.png`) });
      if (errors.length) fail(`tet: page errors at ${viewport.name}: ${errors.join('; ')}`);
      result[viewport.name] = 'shot';
    } finally {
      await context.close();
    }
  }
  return { ok: true, ...result };
}

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: '/tmp/pho-e2e' },
      only: { type: 'string', default: 'keyboard,reload,tet,game,layout,dock' },
    },
  });
  const out = resolve(values.out);
  mkdirSync(out, { recursive: true });
  const wanted = new Set(values.only.split(',').map((s) => s.trim()).filter(Boolean));

  const server = await createServer({ root, logLevel: 'warn', server: { port: 4181, strictPort: true, host: '127.0.0.1' } });
  await server.listen();
  const url = 'http://127.0.0.1:4181';
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const results = {};
  let failed = false;
  try {
    const checks = [
      ['keyboard', () => keyboardCheck(browser, url, out)],
      ['reload', () => reloadCheck(browser, url, out)],
      ['tet', () => tetCheck(browser, url, out)],
      ['layout', () => layoutCheck(browser, url, out, openPage)],
      ['dock', () => dockCheck(browser, url, out)],
      [
        'game',
        () =>
          playGame(browser, url, {
            mode: 'two-humans',
            seed: 11,
            rounds: 30,
            viewport: VIEWPORTS.desktop,
            speed: 8,
            outDir: out,
            maxSteps: 20000,
          }).then((r) => ({ ok: r.errors.length === 0 && r.ended, ended: r.ended, rounds: r.rounds, errors: r.errors })),
      ],
    ];
    for (const [name, run] of checks) {
      if (!wanted.has(name)) continue;
      try {
        results[name] = await run();
        console.log(`${name}: ok ${JSON.stringify(results[name])}`);
        if (results[name].ok === false) failed = true;
      } catch (error) {
        failed = true;
        results[name] = { ok: false, error: error.message };
        console.error(`${name}: FAILED ${error.message}`);
      }
    }
  } finally {
    await browser.close();
    await server.close();
    writeFileSync(join(out, 'e2e-results.json'), JSON.stringify(results, null, 2));
  }
  if (failed) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
