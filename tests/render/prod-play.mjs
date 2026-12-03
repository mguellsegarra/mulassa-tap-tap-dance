import { UNRELEASED_IDS } from '../../src/figures/index.js';
// The production build plays: built with the real vite.config.js (an unreleased figure swapped out by
// tools/deploy/unreleased-figure.mjs, which dev and every other test never run), a Mulassa run starts, the plaça moves
// and nothing throws; the pending Bou's card shows on the way. Needs Playwright (PLAYWRIGHT_DIR, default /tmp/ui-inv-pw)
// and a Chromium: skipped with a message otherwise.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { launchBrowser } from '../../tools/qa/capture-lib.mjs';
import { checkLanePause } from '../jocs/lane-pause.mjs';

const pw = process.env.PLAYWRIGHT_DIR ?? '/tmp/ui-inv-pw', entry = join(pw, 'node_modules/playwright/index.mjs');
if (!existsSync(entry)) { console.log(`prod play: skipped (no Playwright at ${pw})`); process.exit(0); }
const { chromium } = await import(pathToFileURL(entry).href);
let browser;
for (const soft of [false, true]) {
  try { browser = await launchBrowser(chromium, { soft }); break; }
  catch (err) { if (err.code === 'GPU_LOCK_BUSY') throw err; if (soft) { console.log(`prod play: skipped (no Chromium: ${String(err.message).split('\n')[0]})`); process.exit(0); } }
}

const root = fileURLToPath(new URL('../..', import.meta.url)), outDir = mkdtempSync(join(tmpdir(), 'prod-play-'));
let server;
try {
  await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true, reportCompressedSize: false } });
  server = await preview({ root, logLevel: 'error', build: { outDir }, preview: { port: 0, strictPort: false } });
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => localStorage.setItem('gpu-hint', 'off')); // on software GL (no Chrome) its once-ever tip would take the taps
  const errors = []; page.on('pageerror', e => errors.length < 3 && errors.push(e.stack ?? e.message));
  await page.goto(`${server.resolvedUrls.local[0]}?mute`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('loader')?.hidden ?? true, null, { timeout: 120000 });
  await page.mouse.click(187, 400); // the splash's tap
  await page.waitForFunction(() => window.__dbg.G.state === 'select', null, { timeout: 30000 });
  // an unanswered language tip must not outlive the splash: it covers the dock's button and takes its tap
  assert(await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(!document.getElementById('lang-tip')))))), 'the language tip is gone with the splash');
  const selected = () => page.evaluate(() => document.querySelector('.sel-card[aria-selected="true"]')?.dataset.id);
  const step = async dir => { // (force: the buttons pulse)
    // a forced click on an arrow still disabled (select-ui.js updateArrows, until the strip is laid out) does nothing: waiting for
    // it ended this step's timeouts, about one run in two (the disabled arrow itself was not caught in the act)
    const was = await selected(); await page.waitForFunction(id => !document.getElementById(id).disabled, `select-${dir}`, { timeout: 10000 }); await page.click(`#select-${dir}`, { force: true });
    await page.waitForFunction(was => document.querySelector('.sel-card[aria-selected="true"]')?.dataset.id !== was, was, { timeout: 10000 });
  };
  const bouPending = UNRELEASED_IDS.has('bou-tradicional-valls');
  // a released Bou is the new figure: it leads the strip and opens the selector (figures.js isNovelty); a pending one sits two cards on
  await page.waitForFunction(id => document.querySelector('.sel-card[aria-selected="true"]')?.dataset.id === id, bouPending ? 'mulassa-valls' : 'bou-tradicional-valls', { timeout: 30000 });
  if (bouPending) { await step('forward'); await step('forward'); }
  assert.equal(await selected(), 'bou-tradicional-valls', 'the Bou is in the strip');
  assert.equal(await page.evaluate(() => document.getElementById('select-next').disabled), bouPending, 'the production selector follows the Bou release switch');
  if (bouPending) { await step('prev'); await step('prev'); }
  assert.equal(await selected(), bouPending ? 'mulassa-valls' : 'bou-tradicional-valls');
  await page.waitForFunction(() => !document.getElementById('select-next').disabled, null, { timeout: 10000 });
  // back from the pending Bou the dock slides «Tria la dificultat» up from below the screen: tap it once it rests on screen
  await page.waitForFunction(() => {
    const r = document.getElementById('select-next').getBoundingClientRect(), y = Math.round(r.top);
    const still = y === window.__nextY; window.__nextY = y;
    return still && r.bottom <= innerHeight;
  }, null, { timeout: 10000, polling: 100 });
  // a slow machine can spend the selector's 10 s untouched in the waits above: its idle screen (reel-idle.js) then takes the tap
  await page.mouse.move(5, 5);
  await page.waitForFunction(() => !document.body.classList.contains('reel-idle'), null, { timeout: 5000 });
  await page.click('#select-next', { force: true }); // (force: the button pulses)
  await page.waitForFunction(() => document.getElementById('select-next').hidden, null, { timeout: 2000 })
    .catch(() => assert.fail('one tap on a resting «Tria la dificultat» did not open the level step'));
  await page.locator('#select-act button:visible').first().click({ force: true });
  await page.getByText('A BALLAR', { exact: false }).click({ force: true });
  await page.waitForFunction(() => window.__dbg.G.state === 'play', null, { timeout: 30000 });
  await page.waitForTimeout(6000);
  const crowd = await page.evaluate(() => window.__dbg.crowd.map(p => [p.pos.x, p.pos.y]).flat());
  assert(crowd.length && crowd.every(Number.isFinite), 'every spectator stands somewhere');
  assert.deepEqual(errors, [], 'no page error in the production build');
  console.log(`prod play: the production build plays ${bouPending ? 'Mulassa' : 'Bou'} ok`);
  // Mulassa Pop's splash tap: the live figures' box shrinks to the home's, and their WebGL buffer must stay as it is
  // (hero.js fit): a new one stalled the tap 75-146 ms on the S10, as the title glided
  await page.goto(`${server.resolvedUrls.local[0]}pop/?mute`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#tap-start', { timeout: 120000 });
  await page.waitForTimeout(500);
  const hero = () => page.evaluate(() => { const c = document.getElementById('menu-hero'); return { css: c.clientWidth, buffer: c.width }; });
  const splash = await hero();
  await page.click('#tap-start', { force: true }); // (force: it breathes)
  await page.waitForFunction(() => !document.body.matches('.sp-home, .sp-in'), null, { timeout: 10000 });
  const home = await hero();
  assert.notEqual(home.css, splash.css, 'the splash shows the figures in another box than the home');
  assert.equal(home.buffer, splash.buffer, 'the splash tap keeps the figures\' WebGL buffer');
  // the end sheet borrows the same canvas in its own box and keeps that buffer too (CSS contains it): a new one stalled
  // the sheet's opening 79-128 ms on the S10. No taps: the Mulassa runs out and ends the run.
  await page.click('#play', { force: true });
  for (const go of ['#help-go', '#level-go']) await page.locator(go).click({ force: true, timeout: 5000 }).catch(() => {});
  await page.waitForSelector('#end-menu:not([hidden])', { timeout: 90000 });
  await page.waitForTimeout(500);
  const end = await hero();
  assert.notEqual(end.css, home.css, 'the end sheet shows the culprit in another box than the home');
  assert.equal(end.buffer, home.buffer, 'the end sheet keeps the figures\' WebGL buffer');
  assert.deepEqual(errors, [], 'no page error in Mulassa Pop\'s production build');
  console.log('prod play: Mulassa Pop\'s splash tap and end sheet keep their WebGL buffer');
  // Memory's first tap used to open the output device (191 ms on the X230). The cover
  // prepares it, and only the player's gesture starts the music on that same context.
  const memory = await browser.newPage();
  await memory.addInitScript(() => {
    const link = WebGL2RenderingContext.prototype.linkProgram;
    window.__memoryLinks = 0;
    WebGL2RenderingContext.prototype.linkProgram = function (program) {
      window.__memoryLinks++;
      return link.call(this, program);
    };
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); window.__memoryContexts.push(this); }
    };
    window.__memoryContexts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer) window.__memoryLoop = this;
      return start.apply(this, args);
    };
  });
  await memory.goto(`${server.resolvedUrls.local[0]}jocs/memory/`);
  await memory.waitForSelector('#tap-start');
  await memory.locator('#boot').waitFor({ state: 'hidden' });
  assert.equal(await memory.evaluate(() => window.__memoryContexts.length), 1, 'output device opened before the tap');
  assert.equal(await memory.evaluate(() => !!window.__memoryLoop), false, 'no music before the tap');
  await memory.click('#tap-start', { force: true });
  await memory.waitForFunction(() => window.__memoryLoop?.context.state === 'running');
  assert(await memory.evaluate(() => window.__memoryLoop.context === window.__memoryContexts[0]), 'the tap reused the prepared context');
  await memory.waitForFunction(() => !document.body.matches('.sp-home, .sp-in'));
  const warmLinks = await memory.evaluate(() => window.__memoryLinks);
  assert(warmLinks > 0, 'the loading cover linked board programs');
  await memory.locator('#play').press('Enter');
  await memory.waitForFunction(() => document.querySelector('.card-btn') && document.getElementById('next-menu').hidden);
  assert.equal(await memory.evaluate(() => window.__memoryLinks), warmLinks, 'the first deal reuses the linked card program');
  await memory.close();
  console.log('prod play: Memory prepares its output device under the cover and plays its music on tap');
  await checkLanePause(browser, `${server.resolvedUrls.local[0]}jocs/lane/?mute`);
} finally { await server?.close(); await browser.close(); rmSync(outDir, { recursive: true, force: true }); }
