// The layout check, run by `npm run e2e` (check name "layout"): a four-player game (the person plus three bots, seed 5)
// is played through the screen at each size until three states are reached: waiting to roll, a buy decision, and a bot's
// turn. In each state every seat, the turn line, the feed's entries and every enabled action must have a box fully inside
// the viewport and must not overlap another of them. The feed must show at least `feedMin` entries whole (the feed is
// checked only once it holds at least four lines). A screenshot of each state is written to the output directory.

import { join } from 'node:path';

export const LAYOUT_VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, feedMin: 4 },
  { name: 'phone-390x844', width: 390, height: 844, feedMin: 2 },
  { name: 'phone-360x740', width: 360, height: 740, feedMin: 2 },
];
const STATES = ['waiting', 'buy', 'bot'];
const SEED = 5;
const TIMEOUT_MS = 240_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Measures the layout of the current state in the page. Returns the problems found and the count of whole feed lines. */
function measureLayout(feedMin) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const screen = { left: 0, top: 0, right: vw, bottom: vh };
  const box = (node) => {
    const r = node.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const whole = (r, clip) =>
    r.width > 0 && r.height > 0 && r.left >= clip.left - 0.5 && r.top >= clip.top - 0.5 && r.right <= clip.right + 0.5 && r.bottom <= clip.bottom + 0.5;
  const fmt = (r) => `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]`;

  // The feed's list scrolls, so a line counts only where the list shows it.
  const list = document.querySelector('.feed-list');
  const listBox = list ? box(list) : screen;
  const feedClip = {
    left: Math.max(listBox.left, 0),
    top: Math.max(listBox.top, 0),
    right: Math.min(listBox.right, vw),
    bottom: Math.min(listBox.bottom, vh),
  };

  const items = [];
  document.querySelectorAll('.seats .seat').forEach((node, i) => items.push({ name: `seat ${i + 1}`, r: box(node), clip: screen, feed: false }));
  const turn = document.querySelector('.turn-banner');
  if (turn) items.push({ name: 'turn line', r: box(turn), clip: screen, feed: false });
  document.querySelectorAll('.feed-line:not(.muted)').forEach((node, i) => items.push({ name: `feed line ${i + 1}`, r: box(node), clip: feedClip, feed: true }));
  document.querySelectorAll('.actions button:not([disabled])').forEach((node) =>
    items.push({ name: `button ${node.dataset.focusKey ?? node.textContent}`, r: box(node), clip: screen, feed: false }),
  );

  const problems = [];
  const seatCount = document.querySelectorAll('.seats .seat').length;
  if (seatCount < 1) problems.push('no seat is on screen');
  // Items that are not whole inside their clip: a seat, the turn line or a button is a problem; a feed line is just not shown.
  const shown = [];
  for (const item of items) {
    if (whole(item.r, item.clip)) shown.push(item);
    else if (!item.feed) problems.push(`${item.name} is not fully inside the viewport: ${fmt(item.r)}`);
  }
  // Nothing whole may overlap another whole item.
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) {
      const a = shown[i].r;
      const b = shown[j].r;
      const overlap = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      if (overlap) problems.push(`${shown[i].name} ${fmt(a)} overlaps ${shown[j].name} ${fmt(b)}`);
    }
  }
  const feedShown = shown.filter((item) => item.feed).length;
  if (feedShown < feedMin) problems.push(`the feed shows ${feedShown} whole entries, needs ${feedMin}`);
  return { problems, feedShown, seats: seatCount, buttons: items.filter((item) => item.name.startsWith('button')).length };
}

async function snapshot(page) {
  return page.evaluate(() => ({
    keys: [...document.querySelectorAll('.actions button:not([disabled])')].map((b) => b.dataset.focusKey ?? ''),
    dialog: !!document.querySelector('dialog[open]'),
    feed: Number(document.querySelector('.feed')?.dataset.count ?? 0),
    banner: document.querySelector('.turn-banner .status')?.textContent ?? '',
  }));
}

/** A dialog that is open in the way of the game: Escape first; a button of the dialog when Escape does not close it. */
async function clearDialog(page) {
  await page.keyboard.press('Escape');
  await sleep(40);
  if (await page.locator('dialog[open]').count()) {
    await page.locator('dialog[open] button:not([disabled])').first().click({ timeout: 3000 }).catch(() => {});
    await sleep(40);
  }
}

async function captureState(page, vp, out, state) {
  const result = await page.evaluate(measureLayout, vp.feedMin);
  if (result.problems.length) throw new Error(`layout ${vp.name} ${state}: ${result.problems.join('; ')}`);
  await page.screenshot({ path: join(out, `layout-${vp.name}-${state}.png`) });
  return { feedShown: result.feedShown, seats: result.seats, buttons: result.buttons };
}

async function layoutViewport(browser, url, out, vp, openPage) {
  const { context, page, errors } = await openPage(browser, url, { viewport: vp });
  const seen = {};
  const report = {};
  try {
    await page.goto(`${url}/?speed=2`, { waitUntil: 'load' });
    await page.getByRole('radio', { name: '4', exact: true }).check();
    for (const seat of [1, 2, 3]) await page.locator(`input[name="seat-${seat}-kind"][value="bot"]`).check();
    await page.fill('#seed', String(SEED));
    await page.getByRole('button', { name: /Bắt đầu chơi|Start game/ }).click();
    await page.waitForSelector('.game-screen');
    const deadline = Date.now() + TIMEOUT_MS;
    let botPending = false;
    while (STATES.some((state) => !seen[state])) {
      if (Date.now() > deadline) throw new Error(`layout ${vp.name}: the states ${STATES.filter((s) => !seen[s]).join(', ')} were not reached`);
      const st = await snapshot(page);
      if (st.dialog) {
        await clearDialog(page);
        continue;
      }
      const ready = st.feed >= 4;
      if (botPending) {
        // After the person ends a turn the bots play: their turn is the state with nothing for the person to press.
        if (st.keys.length === 0 && !/Lượt của bạn|Your turn/.test(st.banner)) {
          report.bot = await captureState(page, vp, out, 'bot');
          seen.bot = true;
          botPending = false;
        } else {
          await sleep(20);
        }
        continue;
      }
      if (ready && !seen.waiting && st.keys.includes('roll')) {
        report.waiting = await captureState(page, vp, out, 'waiting');
        seen.waiting = true;
      }
      if (ready && !seen.buy && st.keys.includes('buy')) {
        report.buy = await captureState(page, vp, out, 'buy');
        seen.buy = true;
        await page.locator('.actions [data-focus-key="decline"]').click();
        continue;
      }
      if (ready && !seen.bot && st.keys.includes('end-turn')) {
        await page.locator('.actions [data-focus-key="end-turn"]').click();
        botPending = true;
        continue;
      }
      if (st.keys.includes('roll')) {
        await page.locator('.actions [data-focus-key="roll"]').click();
        continue;
      }
      const other = ['stay', 'pass', 'auto', 'open-bid', 'open-offer', 'open-debt', 'open-ride', 'open-choose', 'open-sell-level'].find((k) => st.keys.includes(k));
      if (other) {
        await page.locator(`.actions [data-focus-key="${other}"]`).click();
        continue;
      }
      await sleep(40);
    }
    if (errors.length) throw new Error(`layout ${vp.name}: page errors: ${errors.join('; ')}`);
    return report;
  } finally {
    await context.close();
  }
}

/** The layout check at each size and state. `openPage` is the e2e script's page opener (it collects page errors). */
export async function layoutCheck(browser, url, out, openPage) {
  const results = {};
  for (const vp of LAYOUT_VIEWPORTS) {
    results[vp.name] = await layoutViewport(browser, url, out, vp, openPage);
  }
  return { ok: true, sizes: results };
}
