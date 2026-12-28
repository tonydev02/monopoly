#!/usr/bin/env node
// Plays whole games through the screen only, in headless Chromium (Playwright): it fills the start menu, then presses
// the buttons that are enabled, as a person would. Every choice comes from a seeded random source, so a seed plays the
// same game again. The page's own errors fail the run. Screenshots of each dialog kind are written, once per kind.
//
// Modes:
//   two-humans   two people (both seats played through the screen) until the end screen
//   bots-rounds  one person and three bots until --rounds rounds have been played (or the game ends)
//
// Usage: node scripts/play-e2e.mjs [--mode two-humans|bots-rounds] [--seed N] [--rounds N] [--viewport desktop|phone]
//                                  [--speed N] [--out DIR] [--max-steps N]
// Needs Playwright's Chromium (npx playwright install chromium). The dev server is started by this script.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const VIEWPORTS = {
  desktop: { name: 'desktop-1440x900', width: 1440, height: 900 },
  phone: { name: 'phone-390x844', width: 390, height: 844 },
};
const BUSINESS_KEYS = ['manual-build', 'manual-sell', 'manual-mortgage', 'manual-redeem', 'manual-trade'];
const MANUAL_KINDS = ['build', 'sell', 'mortgage', 'redeem', 'trade'];

/** A seeded random source (mulberry32): the same seed makes the same choices. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (items, rand) => items[Math.floor(rand() * items.length)];

async function enabledKeys(page, scope) {
  return page.$$eval(`${scope} button:not([disabled])`, (buttons) => buttons.map((b) => b.dataset.focusKey ?? ''));
}

async function clickKey(page, scope, key) {
  await page.locator(`${scope} [data-focus-key="${key}"]`).first().click({ timeout: 3000 });
}

/** The decision for the open dialog. Returns a description of what was pressed, or null when nothing can be pressed. */
async function answerDialog(page, kind, rand) {
  const scope = 'dialog[open]';
  const keys = await enabledKeys(page, scope);
  const press = async (key) => {
    await clickKey(page, scope, key);
    return key;
  };
  const rows = keys.filter((k) => /-\d+$/.test(k));
  switch (kind) {
    case 'buy':
      return rand() < 0.75 && keys.includes('buy') ? press('buy') : press(keys.includes('decline') ? 'decline' : 'buy');
    case 'auction':
      return rand() < 0.5 && keys.includes('bid') ? press('bid') : press('pass');
    case 'road': {
      const roads = keys.filter((k) => k.startsWith('road-'));
      return press(pick(roads, rand));
    }
    case 'ride':
      return rand() < 0.6 && rows.some((k) => k.startsWith('ride-')) ? press(pick(rows, rand)) : press('stay');
    case 'choose':
      return press(pick(rows, rand));
    case 'sell-level':
      return press(pick(rows, rand));
    case 'debt':
      if (keys.includes('auto') && rand() < 0.7) return press('auto');
      if (rows.length > 0) return press(pick(rows, rand));
      return keys.includes('auto') ? press('auto') : null;
    case 'handoff':
      return press('handoff');
    case 'answer':
      return rand() < 0.5 && keys.includes('accept') ? press('accept') : press(keys.includes('refuse') ? 'refuse' : 'accept');
    case 'card':
    case 'out':
      return press('continue');
    case 'end':
      return null;
    case 'trade':
      return tradeChoice(page, scope, keys, rand);
    default:
      // build, sell, mortgage, redeem: pick a row, or close the dialog
      if (rows.length > 0 && rand() < 0.6) return press(pick(rows, rand));
      await page.keyboard.press('Escape');
      return 'escape';
  }
}

/** The trade form: a random partner's property and some cash, then send when the screen allows it. */
async function tradeChoice(page, scope, keys, rand) {
  const giveBoxes = page.locator(`${scope} input[type=checkbox][data-focus-key^="give-"]`);
  const getBoxes = page.locator(`${scope} input[type=checkbox][data-focus-key^="get-"]`);
  const giveCount = await giveBoxes.count();
  const getCount = await getBoxes.count();
  if (giveCount > 0 && rand() < 0.5) await giveBoxes.nth(Math.floor(rand() * giveCount)).check();
  if (getCount > 0 && rand() < 0.5) await getBoxes.nth(Math.floor(rand() * getCount)).check();
  if (rand() < 0.5) await page.locator(`${scope} input[data-focus-key="give-cash"]`).fill(String(10 + Math.floor(rand() * 40)));
  if (rand() < 0.3) await page.locator(`${scope} input[data-focus-key="get-cash"]`).fill(String(10 + Math.floor(rand() * 40)));
  const send = await page.locator(`${scope} button[data-focus-key="send"]`).isEnabled();
  if (send) {
    await page.locator(`${scope} button[data-focus-key="send"]`).click();
    return 'send';
  }
  await page.keyboard.press('Escape');
  return 'trade-closed';
}

/** The controls on the action bar when no dialog is open. Business steps are taken now and then. */
async function actionChoice(page, rand) {
  // A dialog can open between the loop's check and this call (playback is asynchronous); let the loop answer it.
  if ((await page.locator('dialog[open]').count()) > 0) return null;
  const keys = await enabledKeys(page, '.actions');
  const business = keys.filter((k) => BUSINESS_KEYS.includes(k));
  if (business.length > 0 && rand() < 0.15) {
    const key = pick(business, rand);
    await clickKey(page, '.actions', key);
    return key;
  }
  const order = ['roll', 'end-turn', 'stay', 'auto', 'open-debt', 'open-ride', 'open-choose', 'open-sell-level', 'open-bid', 'open-offer', 'buy', 'decline', 'pass'];
  const road = keys.filter((k) => k.startsWith('road-'));
  for (const key of order) {
    if (keys.includes(key)) {
      await clickKey(page, '.actions', key);
      return key;
    }
  }
  if (road.length > 0) {
    const key = pick(road, rand);
    await clickKey(page, '.actions', key);
    return key;
  }
  return null;
}

async function readRound(page) {
  return page.locator('.round').first().textContent().then((text) => {
    const match = /(\d+)/.exec(text ?? '');
    return match ? Number(match[1]) : 0;
  }).catch(() => 0);
}

/** Plays one game from the menu. Returns what happened, for the report. */
export async function playGame(browser, url, options) {
  const { mode, seed, rounds, viewport, speed, outDir, maxSteps } = options;
  const shots = join(outDir, viewport.name);
  mkdirSync(shots, { recursive: true });
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    errors.push(`console: ${message.text()}`);
  });
  const rand = random(seed);
  const players = mode === 'two-humans' ? 2 : 4;
  const seats = mode === 'two-humans' ? ['person', 'person'] : ['person', 'bot', 'bot', 'bot'];

  await page.goto(`${url}/?speed=${speed}`, { waitUntil: 'load' });
  await page.getByRole('radio', { name: String(players), exact: true }).check();
  for (let i = 0; i < players; i++) {
    await page.locator(`input[name="seat-${i}-kind"][value="${seats[i] === 'bot' ? 'bot' : 'person'}"]`).check();
  }
  await page.fill('#seed', String(seed));
  await page.screenshot({ path: join(shots, 'menu.png') });
  await page.getByRole('button', { name: 'Bắt đầu chơi' }).click();
  await page.waitForSelector('.game-screen');

  const seen = new Set();
  const trail = [];
  let steps = 0;
  let idle = 0;
  let ended = false;
  let nameplateShot = false;
  while (steps < maxSteps) {
    const kind = await page.evaluate(() => document.querySelector('dialog[open]')?.dataset.dialog ?? null);
    const round = await readRound(page);
    if (mode === 'bots-rounds' && round >= rounds) break;
    if (kind === 'end') {
      if (!seen.has('end')) {
        seen.add('end');
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(shots, 'end.png') });
        const standings = await page.locator('dialog[open] table.standings').innerText();
        trail.push({ round, standings: standings.replace(/\s+/g, ' ').trim() });
      }
      ended = true;
      break;
    }
    if (kind) {
      if (!seen.has(kind)) {
        seen.add(kind);
        await page.waitForTimeout(120);
        await page.screenshot({ path: join(shots, `dialog-${kind}.png`) });
      }
      const pressed = await answerDialog(page, kind, rand);
      if (pressed === null) {
        idle += 1;
      } else {
        idle = 0;
        trail.push({ round, dialog: kind, pressed });
      }
    } else {
      // The lookup is on wide screens only (a phone taps the board instead).
      if (!nameplateShot && (await page.locator('.lookup select').isVisible().catch(() => false))) {
        await page.locator('.lookup select').selectOption({ index: 2 });
        await page.locator('.lookup button').click();
        await page.waitForTimeout(120);
        await page.screenshot({ path: join(shots, 'nameplate.png') });
        await page.locator('.nameplate .dialog-close').click();
        nameplateShot = true;
      }
      const pressed = await actionChoice(page, rand).catch((error) => {
        // A dialog that opened over the button blocks the click; the next pass answers it.
        if (error.name === 'TimeoutError') return null;
        throw error;
      });
      if (pressed === null) {
        idle += 1;
        await page.waitForTimeout(120);
      } else {
        idle = 0;
        trail.push({ round, pressed });
      }
    }
    steps += 1;
    if (idle > 600) throw new Error(`no control became available for 72 s (seed ${seed}, round ${round}, last ${JSON.stringify(trail.slice(-3))})`);
  }
  const finalRound = await readRound(page);
  const status = await page.locator('.actions .status').textContent().catch(() => '');
  await context.close();
  return { seed, mode, viewport: viewport.name, steps, rounds: finalRound, ended, kinds: [...seen].sort(), errors: errors.filter((e) => !/GL Driver Message/.test(e)), trail: trail.slice(-12), status };
}

async function main() {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string', default: 'two-humans' },
      seed: { type: 'string', default: '1' },
      rounds: { type: 'string', default: '30' },
      viewport: { type: 'string', default: 'desktop' },
      speed: { type: 'string', default: '8' },
      out: { type: 'string', default: '/tmp/pho-e2e' },
      'max-steps': { type: 'string', default: '20000' },
    },
  });
  const viewport = VIEWPORTS[values.viewport];
  if (!viewport) throw new Error(`no viewport ${values.viewport}`);
  const server = await createServer({ root, logLevel: 'warn', server: { port: 4180, strictPort: true, host: '127.0.0.1' } });
  await server.listen();
  const url = `http://127.0.0.1:4180`;
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const result = await playGame(browser, url, {
      mode: values.mode,
      seed: Number(values.seed),
      rounds: Number(values.rounds),
      viewport,
      speed: Number(values.speed),
      outDir: resolve(values.out),
      maxSteps: Number(values['max-steps']),
    });
    const file = join(resolve(values.out), `${values.mode}-${values.viewport}-${values.seed}.json`);
    writeFileSync(file, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ...result, trail: undefined }, null, 2));
    if (result.errors.length > 0) process.exitCode = 1;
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
