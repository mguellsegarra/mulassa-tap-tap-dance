// Mini-game Device Farm flow driver (Memory & Lane) for farm-test.mjs. Zero external dependencies at runtime on
// AWS Device Farm: `runJocsFlow` speaks only through the small driver interface (`nav`, `js`, `clickSel`, `tapPoint`,
// `background`, `screenshot`, `sleep`), so farm-test.mjs drives it over Appium WebDriver HTTP and local dry-runs drive
// the exact same code against a local QA_BUILD=1 production build before spending AWS minutes.
// Flow shape in farm-plan.json: { label, game: 'memory' | 'lane', url, backgroundSeconds?, runSeconds?, maxSeconds }

export const JOCS_PROBE = `if (window.__farm) return;
const F = window.__farm = { sec: {}, long: [], menu: [], mark: null, errors: [], glLost: 0, n: 0, playT0: null };
const pushErr = s => { if (F.errors.length < 30) F.errors.push(String(s).slice(0, 200)); };
addEventListener('error', e => pushErr(e.message || e.error || 'error'));
addEventListener('unhandledrejection', e => pushErr('rejection: ' + (e.reason?.message ?? e.reason)));
addEventListener('webglcontextlost', () => { F.glLost++; pushErr('webglcontextlost'); }, true);
const isPlaying = () => {
  const hud = document.getElementById('hud');
  if (hud && document.getElementById('pause-menu')) return !hud.hidden && document.getElementById('pause-menu').hidden && (document.getElementById('end-menu')?.hidden ?? true);
  const home = document.getElementById('home');
  if (home) return home.hidden && (document.getElementById('next-menu')?.hidden ?? true) && (document.getElementById('done-menu')?.hidden ?? true);
  return false;
};
let last = 0;
const tick = t => {
  const d = t - last, play = isPlaying();
  if (play && F.playT0 == null) F.playT0 = t;
  if (last && play) {
    const s = Math.max(0, Math.floor((t - F.playT0) / 1000)), b = F.sec[s] ??= [0, 0, 0, 0];
    b[0]++; if (d > 25) b[1]++; if (d > 50) b[2]++; if (d > b[3]) b[3] = Math.round(d);
    if (d > 50 && F.long.length < 400) F.long.push([+((t - F.playT0) / 1000).toFixed(2), Math.round(d)]);
  } else if (last && d > 50 && F.menu.length < 200) F.menu.push([Math.round(t), Math.round(d)]);
  F.n++; last = t; requestAnimationFrame(tick);
};
requestAnimationFrame(tick);`;

export const JOCS_DONE = `const anims = {};
for (const a of document.getAnimations?.() ?? []) {
  const e = a.effect?.target, k = (a.animationName ?? 'transition') + ' ' + (e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.') + (a.effect.pseudoElement ?? '') : '?');
  if (a.playState === 'running') anims[k] = (anims[k] ?? 0) + 1;
}
return { ...(window.__farm ?? {}), anims, ua: navigator.userAgent, dpr: devicePixelRatio, w: innerWidth, h: innerHeight };`;

async function waitUntil(fn, timeoutMs, stepMs, sleep) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(stepMs);
  }
  return false;
}

async function bootAndTap({ flow, run, nav, js, clickSel, screenshot, sleep, save }) {
  await nav(flow.url);
  const booted = await waitUntil(
    () => js('const b = document.getElementById("boot"), ts = document.getElementById("tap-start"); return document.documentElement.classList.contains("ready") && (!b || b.hidden) && (!ts || !ts.inert);'),
    60_000, 500, sleep,
  );
  run.bootMs = await js('return Math.round(performance.now());');
  run.checks.booted = booted;
  if (!booted) {
    run.notes.push('boot never reached html.ready / #boot hidden');
    await screenshot('boot-timeout');
    return false;
  }
  await js(JOCS_PROBE);
  await screenshot('tap-start');

  // Native tap on #tap-start unlocks iOS Safari WebAudio and glides into the game's home screen.
  const hasTap = await js('return !!document.getElementById("tap-start");');
  if (hasTap) {
    try { await clickSel('#tap-start'); }
    catch (e) { run.notes.push(`tap-start click: ${e.message}`); }
  }
  const homeSel = flow.game === 'memory' ? '#home' : '#menu';
  const tapStart = await waitUntil(
    () => js('const h = document.querySelector(arguments[0]); return !document.getElementById("tap-start") && !document.body.classList.contains("sp-home") && !!h && !h.hidden;', [homeSel]),
    10_000, 300, sleep,
  );
  run.checks.tapStart = tapStart;
  if (!tapStart) run.notes.push('tap-start did not transition to home');
  await sleep(600);
  await screenshot('home');
  save();
  return tapStart;
}

// Memory Level 1 (8 cards, 4 pairs) deterministic solver using only production DOM aria-labels (no DEV hooks).
async function runMemory({ flow, run, js, clickSel, background, screenshot, sleep, save }) {
  await js('window.__farm.mark = Math.round(performance.now());');
  await clickSel('#play');
  const dealt = await waitUntil(
    () => js('const nm = document.getElementById("next-menu"); return (!nm || nm.hidden) && document.querySelectorAll(".card-btn").length >= 4 && !document.getElementById("page")?.inert;'),
    15_000, 300, sleep,
  );
  run.checks.dealt = dealt;
  if (!dealt) { run.notes.push('Memory level did not deal'); await screenshot('deal-fail'); return; }
  await screenshot('deal');

  const cardCount = await js('return document.querySelectorAll(".card-btn").length;');
  const readCards = () => js('return [...document.querySelectorAll(".card-btn")].map((b, i) => ({ i, label: b.getAttribute("aria-label") || "", up: b.getAttribute("aria-disabled") === "true" }));');
  const clickCard = async idx => {
    try { await clickSel(`.card-btn:nth-of-type(${idx + 1})`); }
    catch { await js('document.querySelectorAll(".card-btn")[arguments[0]]?.click();', [idx]); }
  };

  // Flip two cards, then background the app to verify WebGL survival and cleanMiss on return.
  const known = new Map(), matched = new Set();
  await clickCard(0);
  await sleep(350);
  let snap = await readCards();
  if (snap[0]?.up) known.set(0, snap[0].label);
  await clickCard(1);
  await sleep(350);
  snap = await readCards();
  if (snap[1]?.up) known.set(1, snap[1].label);
  if (known.get(0) && known.get(0) === known.get(1)) { matched.add(0); matched.add(1); }
  await screenshot('two-cards');

  const bgSec = flow.backgroundSeconds ?? 3;
  const bg = await background(bgSec);
  await sleep(1000);
  const afterBg = await js('return { cards: document.querySelectorAll(".card-btn").length, glLost: window.__farm?.glLost ?? 0, failed: !!window.__gameFailed };');
  run.checks.background = bg.mode;
  run.checks.backgroundSurvived = afterBg.cards === cardCount && afterBg.glLost === 0 && !afterBg.failed;
  if (!run.checks.backgroundSurvived) run.notes.push(`after background: ${JSON.stringify(afterBg)}`);
  await screenshot('after-bg');

  // Finish Level 1 deterministically using observed aria-labels (works on QA_BUILD=1 prod build).
  const deadline = Date.now() + (flow.maxSeconds ?? 75) * 1000;
  for (let turn = 0; turn < cardCount * 2 + 4 && Date.now() < deadline; turn++) {
    const done = await js('return !document.getElementById("done-menu").hidden;');
    if (done) break;
    snap = await readCards();
    for (const c of snap) if (c.up && c.label) known.set(c.i, c.label);

    const byName = new Map();
    for (const [idx, name] of known) {
      if (matched.has(idx)) continue;
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(idx);
    }
    const pair = [...byName.values()].find(idxs => idxs.length === 2);
    if (pair) {
      const [a, b] = pair;
      await clickCard(a); await sleep(250);
      await clickCard(b); await sleep(850);
      matched.add(a); matched.add(b);
      continue;
    }

    const unknown = [];
    for (let i = 0; i < cardCount; i++) if (!known.has(i) && !matched.has(i)) unknown.push(i);
    if (!unknown.length) break;
    const a = unknown[0];
    await clickCard(a); await sleep(400);
    snap = await readCards();
    const nameA = snap[a]?.up ? snap[a].label : await js('return document.getElementById("live")?.textContent || "";');
    if (nameA) known.set(a, nameA);

    const partner = [...known.entries()].find(([i, n]) => n === nameA && i !== a && !matched.has(i))?.[0];
    if (partner != null) {
      await clickCard(partner); await sleep(850);
      matched.add(a); matched.add(partner);
      continue;
    }

    const b = unknown[1] ?? [...Array(cardCount).keys()].find(i => i !== a && !matched.has(i));
    if (b == null) break;
    await clickCard(b); await sleep(400);
    snap = await readCards();
    const nameB = snap[b]?.up ? snap[b].label : await js('return document.getElementById("live")?.textContent || "";');
    if (nameB) known.set(b, nameB);
    if (nameA && nameB && nameA === nameB) { matched.add(a); matched.add(b); await sleep(700); }
    else await sleep(750);
  }

  const levelDone = await waitUntil(() => js('return !document.getElementById("done-menu").hidden;'), 6000, 300, sleep);
  run.checks.levelDone = levelDone;
  if (!levelDone) run.notes.push('#done-menu never appeared');
  await screenshot('done');

  if (levelDone) {
    await clickSel('#to-levels');
    const levelsShown = await waitUntil(() => js('return !document.getElementById("levels-menu").hidden;'), 5000, 250, sleep);
    run.checks.levelsShown = levelsShown;
    if (!levelsShown) run.notes.push('#levels-menu did not open from #to-levels');
    await screenshot('levels');
  }
  save();
}

// Lane flow: boot -> #tap-start -> #play -> lane switches -> background_app pause check -> #resume -> crash -> #end-menu.
async function runLane({ flow, run, js, clickSel, tapPoint, background, screenshot, sleep, save }) {
  await js('window.__farm.mark = Math.round(performance.now());');
  await clickSel('#play');
  const started = await waitUntil(
    () => js('const h = document.getElementById("hud"), d = Number(document.getElementById("dist-n")?.textContent || 0); return !!h && !h.hidden && d > 0;'),
    10_000, 250, sleep,
  );
  run.checks.started = started;
  if (!started) { run.notes.push('Lane run did not start (#hud hidden or dist 0)'); await screenshot('start-fail'); return; }
  await sleep(600);
  await screenshot('running');

  // Exercise left/right lane switches before backgrounding.
  const dims = await js('return { w: innerWidth, h: innerHeight };');
  await tapPoint(Math.round(dims.w * 0.2), Math.round(dims.h * 0.55));
  await sleep(500);
  await tapPoint(Math.round(dims.w * 0.8), Math.round(dims.h * 0.55));
  await sleep(400);

  const stateBeforeBg = await js('return { dist: Number(document.getElementById("dist-n")?.textContent || 0), ended: !document.getElementById("end-menu").hidden, paused: !document.getElementById("pause-menu").hidden };');
  run.samples.push({ at: 'before-bg', ...stateBeforeBg });

  // Background mid-run (if she somehow crashed early, restart once so background pause is still tested).
  if (stateBeforeBg.ended) {
    run.notes.push('crashed before background check; restarting once via #again');
    await clickSel('#again');
    await sleep(900);
  }

  const bgSec = flow.backgroundSeconds ?? 3;
  const bg = await background(bgSec);
  await sleep(900);
  const afterBg = await js('const pm = document.getElementById("pause-menu"); return { paused: !pm.hidden, unasked: pm.hasAttribute("data-unasked"), dist: Number(document.getElementById("dist-n")?.textContent || 0), glLost: window.__farm?.glLost ?? 0 };');
  run.checks.background = bg.mode;
  run.checks.pausedOnBackground = afterBg.paused && afterBg.glLost === 0;
  run.samples.push({ at: 'after-bg', ...afterBg });
  if (!afterBg.paused) run.notes.push(`expected #pause-menu after background (${bg.mode})`);
  await screenshot('paused');

  if (afterBg.paused) {
    await clickSel('#resume');
    await sleep(400);
    const rightAfterResume = await js('return { paused: !document.getElementById("pause-menu").hidden, dist: Number(document.getElementById("dist-n")?.textContent || 0) };');
    run.samples.push({ at: 'resume+400ms', ...rightAfterResume });
    run.checks.noSpeedJump = (rightAfterResume.dist - afterBg.dist) < 35;
    if (!run.checks.noSpeedJump) run.notes.push(`speed jump after resume: ${afterBg.dist}m -> ${rightAfterResume.dist}m in 400ms`);

    // Wait past page-audio.js STALL_MS (1000 ms) to catch any iOS audio-stall auto-re-pause regression.
    await sleep(1300);
    const afterStallWindow = await js('return { paused: !document.getElementById("pause-menu").hidden, ended: !document.getElementById("end-menu").hidden, dist: Number(document.getElementById("dist-n")?.textContent || 0) };');
    run.samples.push({ at: 'resume+1700ms', ...afterStallWindow });
    run.checks.resumeStayedRunning = !afterStallWindow.paused;
    if (afterStallWindow.paused) {
      run.notes.push(`re-paused automatically after resume at ${afterStallWindow.dist}m (check audio wake / mode order)`);
      await screenshot('repaused-bug');
      await clickSel('#resume');
    }
  }

  // Stop steering so the runner hits an obstacle and reaches #end-menu.
  const runWaitMs = (flow.runSeconds ?? 18) * 1000;
  const ended = await waitUntil(async () => {
    const st = await js('return { ended: !document.getElementById("end-menu").hidden, paused: !document.getElementById("pause-menu").hidden, dist: Number(document.getElementById("dist-n")?.textContent || 0) };');
    if (st.ended) return true;
    if (st.paused) await clickSel('#resume').catch(() => {}); // keep moving toward #end-menu even if stall re-paused
    return false;
  }, runWaitMs, 600, sleep);

  const endInfo = await js('return { ended: !document.getElementById("end-menu").hidden, title: document.getElementById("end-title")?.textContent || "", score: document.getElementById("end-score")?.textContent || "", rank: document.getElementById("end-rank")?.hidden ? null : document.getElementById("end-rank")?.textContent };');
  run.checks.ended = ended && !!endInfo.title && !!endInfo.score;
  run.samples.push({ at: 'end', ...endInfo });
  if (!run.checks.ended) run.notes.push(`#end-menu incomplete: ${JSON.stringify(endInfo)}`);
  await screenshot('end');
  save();
}

export async function runJocsFlow(ctx) {
  const { flow, run, js, save } = ctx;
  run.checks = {};
  if (flow.game !== 'memory' && flow.game !== 'lane') {
    run.notes.push(`unknown mini-game «${flow.game}»`);
    return;
  }
  const ok = await bootAndTap(ctx);
  if (ok) {
    if (flow.game === 'memory') await runMemory(ctx);
    else await runLane(ctx);
  }
  Object.assign(run, await js(JOCS_DONE));
  run.checks.glLost = run.glLost ?? 0;
  run.checks.zeroErrors = (run.errors?.length ?? 0) === 0;
  save();
}

// Local browser dry-run (never executed on Device Farm, where farm-test.mjs imports runJocsFlow):
// usage: node tools/qa/device/farm-jocs.mjs --dry-run <plan.json> [outDir=/tmp/mulassa-jocs-dryrun]
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv.includes('--dry-run')) {
  const { readFileSync, writeFileSync, mkdirSync, existsSync } = await import('node:fs');
  const { pathToFileURL } = await import('node:url');
  const pos = process.argv.slice(2).filter(a => a !== '--dry-run');
  const [planFile, outDir = '/tmp/mulassa-jocs-dryrun'] = pos;
  if (!planFile) { console.error('usage: farm-jocs.mjs --dry-run <plan.json> [outDir]'); process.exit(2); }
  const plan = JSON.parse(readFileSync(planFile, 'utf8'));
  const pwEntry = `${process.env.PLAYWRIGHT_DIR ?? '/tmp/ui-inv-pw'}/node_modules/playwright/index.mjs`;
  const { chromium } = await import(existsSync(pwEntry) ? pathToFileURL(pwEntry).href : 'playwright');
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const result = { device: 'local-dry-run-chrome', flows: [] };
  const save = () => writeFileSync(`${outDir}/mulassa-perf.json`, JSON.stringify(result, null, 2));
  try {
    for (const flow of plan.flows.filter(f => f.game)) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const consoleErrors = [];
      page.on('pageerror', e => consoleErrors.push(`pageerror: ${e.message}`));
      page.on('console', m => { if (m.type() === 'error') consoleErrors.push(`console.error: ${m.text()}`); });
      const run = { ...flow, samples: [], notes: [] };
      result.flows.push(run);
      const js = (script, args = []) => page.evaluate(({ s, a }) => new Function(s).apply(null, a), { s: script, a: args });
      const clickSel = async sel => {
        const loc = page.locator(sel).first();
        await loc.waitFor({ state: 'visible', timeout: 8000 });
        const box = await loc.boundingBox();
        if (box && box.width > 0 && box.height > 0) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        else await loc.click({ force: true, timeout: 8000 });
      };
      const tapPoint = (x, y) => page.mouse.click(x, y);
      // Desktop Chrome has no Appium background_app: emulate page leave via blur + hidden visibilitychange, then return.
      const background = async seconds => {
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { value: true, configurable: true });
          Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new Event('blur'));
        });
        await sleep(Math.min(seconds, 2) * 1000);
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { value: false, configurable: true });
          Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new Event('focus'));
        });
        return { mode: 'dryrun:visibility+blur' };
      };
      const screenshot = step => page.screenshot({ path: `${outDir}/${flow.label}-${step}.png` });
      try {
        await runJocsFlow({ flow, run, nav: url => page.goto(url, { waitUntil: 'domcontentloaded' }), js, clickSel, tapPoint, background, screenshot, sleep, save });
        run.consoleErrors = consoleErrors;
      } finally {
        await ctx.close();
      }
      save();
    }
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(result.flows.map(f => ({
    label: f.label, game: f.game, bootMs: f.bootMs, checks: f.checks,
    notes: f.notes, errors: f.errors, consoleErrors: f.consoleErrors,
  })), null, 2));
}
