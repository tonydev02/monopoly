#!/usr/bin/env node
// Builds the game, serves dist/, and measures the board against the performance budget (design section 5.2).
// Writes screenshots and measurements.json to the output folder (default: a new folder under /tmp).
// Headless Chromium draws with SwiftShader (software), so frame rate and GPU memory are NOT measured here:
// the output says so, and the numbers are for the CPU side and the built files.
//
// Usage: node scripts/measure-board.mjs [outDir]

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(process.argv[2] ?? `/tmp/pho-board-${Date.now()}`);
const port = 4173;
const url = `http://127.0.0.1:${port}/?demo&measure`; // the demo shows the board; the menu hides the canvas
const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, dpr: 1 },
  { name: 'phone-390x844', width: 390, height: 844, dpr: 2 },
];
const BOOT_LOADS = 5;
// Space indices whose strip centres are sampled (streets 1 and 3 on the bottom edge), and a paper point inside
// tile 1's label margin. Coordinates are from layout.ts: the bottom edge is z = 4 to 5 with a strip band of 0.14.
const SAMPLES = [
  { name: 'strip space 1 Hai Bà Trưng (Cần Thơ)', world: [3.5, 0.024, 4.1], expectHex: '#6FAE4E' },
  { name: 'strip space 4 Bùi Viện (Sài Gòn)', world: [0.5, 0.024, 4.1], expectHex: '#F0B429' },
  { name: 'paper inside tile 1 label margin', world: [3.15, 0.02, 4.85], expectHex: '#F4EAD5' },
];

mkdirSync(outDir, { recursive: true });

function kib(bytes) {
  return Math.round(bytes / 1024);
}

/** Compressed sizes of the built files, as the browser would download them. */
function downloadSizes() {
  const assets = readdirSync(join(root, 'dist', 'assets'))
    .filter((name) => name.endsWith('.js') || name.endsWith('.css'))
    .map((name) => join(root, 'dist', 'assets', name));
  const rows = [];
  let total = { raw: 0, gzip: 0, brotli: 0 };
  let script = { raw: 0, gzip: 0, brotli: 0 };
  for (const path of [join(root, 'dist', 'index.html'), ...assets]) {
    const data = readFileSync(path);
    const row = {
      file: path.replace(`${root}/`, ''),
      raw: data.length,
      gzip: gzipSync(data, { level: 9 }).length,
      brotli: brotliCompressSync(data, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
      }).length,
    };
    rows.push(row);
    total = { raw: total.raw + row.raw, gzip: total.gzip + row.gzip, brotli: total.brotli + row.brotli };
    if (path.endsWith('.js')) script = { raw: row.raw, gzip: row.gzip, brotli: row.brotli };
  }
  return { rows, total, script };
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`preview server did not start at ${url}`);
}

/** Sum of resident memory (KiB) of every process that belongs to one browser profile. */
function residentKiB(profileDir) {
  const ps = execFileSync('ps', ['-eo', 'rss=,args='], { encoding: 'utf8' });
  let total = 0;
  let count = 0;
  for (const line of ps.split('\n')) {
    if (!line.includes(profileDir)) continue;
    total += Number.parseInt(line.trim(), 10) || 0;
    count += 1;
  }
  return { kib: total, processes: count };
}

async function measureViewport(browserArgs, viewport) {
  const profileDir = join(outDir, `profile-${viewport.name}`);
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.dpr,
    args: browserArgs,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    // The pixel readback below causes these two; they are not game problems.
    if (/GPU stall due to ReadPixels|willReadFrequently/.test(text)) return;
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${text}`);
  });

  const blankRss = residentKiB(profileDir);
  const loads = [];
  for (let run = 0; run < BOOT_LOADS; run++) {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(
      () => performance.getEntriesByName('board-ready').length > 0 && Boolean(window.phoPhuong),
      null,
      { timeout: 30000 },
    );
    loads.push(await page.evaluate(() => performance.getEntriesByName('board-ready')[0].startTime));
  }

  // Let the first frame settle, then look at the state that frame left behind.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const screenshot = join(outDir, `board-${viewport.name}.png`);
  await page.screenshot({ path: screenshot });

  // The demo keeps playing on the board; stop it, let its last step finish, then set the table to fixed views below. Without
  // this, a Tết round in the demo would be counted in the readings for the other rounds.
  await page.evaluate(() => window.phoPhuong.demo?.stop());
  await page.waitForTimeout(1500);

  const state = await page.evaluate((samples) => {
    const stage = window.phoPhuong;
    const { renderer, scene, camera } = stage;
    // What the scene holds before culling: every visible mesh, counted with all its instances. three.js culls instanced
    // meshes by a bounding sphere cached at their first draw, so renderer.info can miss buildings added later; this does not.
    const holding = () => {
      let meshes = 0;
      let triangles = 0;
      scene.traverseVisible((object) => {
        if (!object.isMesh) return;
        meshes += 1;
        const geometry = object.geometry;
        const corners = geometry.index ? geometry.index.count : geometry.attributes.position.count;
        triangles += (corners / 3) * (object.isInstancedMesh ? object.count : 1);
      });
      return { meshes, triangles };
    };
    // The budget view: four tokens, two dice, round 1 (not Tết), no buildings.
    const empty = Array.from({ length: 36 }, () => 0);
    // No owners yet: the owner marks are one instanced mesh with a slot per property, so their cost does not depend on who owns what.
    stage.table.sync({
      tokens: [1, 10, 19, 28],
      levels: empty,
      owners: Array.from({ length: 40 }, () => null),
      mortgaged: Array.from({ length: 40 }, () => false),
      landed: null,
      dice: [3, 4],
      round: 1,
      tet: false,
    });
    stage.tet.setOn(false);
    renderer.render(scene, camera);
    const startDrawCalls = renderer.info.render.calls;
    const startTriangles = renderer.info.render.triangles;
    const startHolding = holding();
    let texture = null;
    let meshes = 0;
    scene.traverse((object) => {
      if (object.isMesh) meshes += 1;
      if (object.material && object.material.map && !texture) texture = object.material.map;
    });

    // Sample pixels from the frame just drawn (same task, so the drawing buffer is still valid).
    const canvas = renderer.domElement;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const copyContext = copy.getContext('2d');
    copyContext.drawImage(canvas, 0, 0);
    const Vector3 = camera.position.constructor;
    const pixels = samples.map((sample) => {
      const projected = new Vector3(...sample.world).project(camera);
      const x = Math.round(((projected.x + 1) / 2) * canvas.width);
      const y = Math.round(((1 - projected.y) / 2) * canvas.height);
      const [r, g, b] = copyContext.getImageData(x, y, 1, 1).data;
      return { name: sample.name, expectHex: sample.expectHex, rgb: [r, g, b] };
    });

    // The budget rows are read with every street at level 4 (design section 5.2): the heaviest the board can show.
    stage.table.fillStreets(4);
    renderer.render(scene, camera);
    const info = renderer.info;
    const levelHolding = holding();

    // Average CPU-side cost of a frame; finish() waits for the software GL queue, so it is not GPU time on real hardware.
    const frames = 60;
    const started = performance.now();
    for (let frame = 0; frame < frames; frame++) renderer.render(scene, camera);
    renderer.getContext().finish();
    const msPerFrame = (performance.now() - started) / frames;

    // The same with a Tết round on: the lanterns and the petals are added (tet.ts). The petals move, so each frame draws them.
    stage.tet.setOn(true);
    stage.tet.tick(performance.now());
    renderer.render(scene, camera);
    const tetDrawCalls = renderer.info.render.calls;
    const tetTriangles = renderer.info.render.triangles;
    const tetHolding = holding();
    const tetStarted = performance.now();
    for (let frame = 0; frame < frames; frame++) {
      stage.tet.tick(performance.now());
      renderer.render(scene, camera);
    }
    renderer.getContext().finish();
    const tetMsPerFrame = (performance.now() - tetStarted) / frames;
    stage.tet.setOn(false);
    // A Tết round's lanterns and petals are a few hundred triangles; this reading is the whole Tết scene.

    return {
      startHolding,
      levelHolding,
      tetHolding,
      tetDrawCalls,
      tetTriangles,
      tetMsPerFrame,
      startDrawCalls,
      startTriangles,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs ? info.programs.length : null,
      meshes,
      texture: texture ? { width: texture.image.width, height: texture.image.height } : null,
      devicePixelRatio: renderer.getPixelRatio(),
      drawingBuffer: { width: canvas.width, height: canvas.height },
      msPerFrame,
      pixels,
    };
  }, SAMPLES);

  const jsHeap = await (async () => {
    const session = await context.newCDPSession(page);
    await session.send('Performance.enable');
    const { metrics } = await session.send('Performance.getMetrics');
    return metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value ?? null;
  })();
  const rss = residentKiB(profileDir);

  await context.close();
  return {
    viewport,
    screenshot,
    timeToBoardMs: { runs: loads.map((ms) => Math.round(ms)), median: Math.round(median(loads)) },
    ...state,
    jsHeapBytes: jsHeap,
    residentKiBWithBoard: rss.kib,
    residentKiBBlankPage: blankRss.kib,
    browserProcesses: rss.processes,
    problems,
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Build first, so the measurement is of the code as it stands.
execFileSync('npm', ['run', '-s', 'build'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const downloads = downloadSizes();

const preview = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: root,
  stdio: 'ignore',
});

const browserArgs = ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const results = [];
try {
  await waitForServer();
  for (const viewport of VIEWPORTS) {
    results.push(await measureViewport(browserArgs, viewport));
  }
} finally {
  preview.kill();
}

const report = { outDir, downloads, results };
writeFileSync(join(outDir, 'measurements.json'), JSON.stringify(report, null, 2));

console.log(`downloads (bytes): raw ${downloads.total.raw}, gzip ${downloads.total.gzip}, brotli ${downloads.total.brotli}`);
console.log(`script (bytes): raw ${downloads.script.raw}, gzip ${downloads.script.gzip}, brotli ${downloads.script.brotli}`);
for (const result of results) {
  console.log(`\n${result.viewport.name}`);
  console.log(`  time to board: median ${result.timeToBoardMs.median} ms, runs ${result.timeToBoardMs.runs.join(', ')}`);
  console.log(`  start position (tokens, dice): held ${result.startHolding.triangles} triangles in ${result.startHolding.meshes} meshes; drawn ${result.startDrawCalls} calls, ${result.startTriangles} triangles`);
  console.log(`  every street at level 4: held ${result.levelHolding.triangles} triangles in ${result.levelHolding.meshes} meshes; drawn ${result.drawCalls} calls, ${result.triangles} triangles`);
  console.log(`  with a Tết round: held ${result.tetHolding.triangles} triangles in ${result.tetHolding.meshes} meshes; drawn ${result.tetDrawCalls} calls, ${result.tetTriangles} triangles; cpu ms per frame ${result.tetMsPerFrame.toFixed(2)}`);
  console.log(`  geometries ${result.geometries}, textures ${result.textures}, programs ${result.programs}`);
  console.log(`  label texture ${result.texture?.width}x${result.texture?.height}`);
  console.log(`  cpu ms per frame (software GL) ${result.msPerFrame.toFixed(2)}`);
  console.log(`  js heap ${kib(result.jsHeapBytes ?? 0)} KiB, resident ${result.residentKiBWithBoard} KiB (blank page ${result.residentKiBBlankPage} KiB, ${result.browserProcesses} processes)`);
  for (const pixel of result.pixels) console.log(`  pixel ${pixel.name}: rgb ${pixel.rgb.join(',')} vs data/design ${pixel.expectHex}`);
  if (result.problems.length) console.log(`  problems: ${result.problems.join(' | ')}`);
}
console.log(`\nwritten: ${join(outDir, 'measurements.json')}`);
