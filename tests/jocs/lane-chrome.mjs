// Lane's Safari edge chrome (chrome.js + input.js watchDim): syncs --edge-* and theme-color with the real day/night
// sky and road palettes, keeps boot orange until .ready, throttles in-run DOM writes, and enforces dim / shot / rotate precedence.
import assert from 'node:assert/strict';
import { lookAtPhase } from '../../src/jocs/games/lane/daycycle.js';

const observers = [];
class FakeMutationObserver {
  constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
  observe(target, opts) { this.targets.push({ target, opts }); }
  disconnect() { this.targets.length = 0; }
}
const notify = (target, attr) => {
  for (const o of observers) {
    if (o.targets.some(t => (t.target === target || t.opts?.subtree) && (!t.opts?.attributeFilter || t.opts.attributeFilter.includes(attr)))) o.cb();
  }
};

const makeClassList = (el, initial = []) => {
  const set = new Set(initial);
  return {
    contains: c => set.has(c),
    add: (...cs) => { for (const c of cs) set.add(c); notify(el, 'class'); },
    remove: (...cs) => { for (const c of cs) set.delete(c); notify(el, 'class'); },
  };
};

const props = new Map();
let propWrites = 0;
const attrs = new Set();
const root = {
  style: { setProperty(k, v) { props.set(k, v); propWrites++; } },
  toggleAttribute(name, force) { const on = force ?? !attrs.has(name); if (on) attrs.add(name); else attrs.delete(name); return on; },
  hasAttribute: name => attrs.has(name),
};
root.classList = makeClassList(root);

const body = {};
body.classList = makeClassList(body);

const covers = Object.fromEntries(['pause-menu', 'end-menu', 'board-menu', 'card-menu', 'credits-menu'].map(id => {
  const el = { id, _hidden: true };
  el.classList = makeClassList(el);
  Object.defineProperty(el, 'hidden', {
    get() { return this._hidden; },
    set(v) { this._hidden = !!v; notify(el, 'hidden'); },
  });
  return [id, el];
}));

let sheetOpen = false;
const meta = { content: '#e8681c' };
let nowMs = 1000;

globalThis.MutationObserver = FakeMutationObserver;
globalThis.performance = { now: () => nowMs };
globalThis.document = {
  documentElement: root,
  body,
  getElementById: id => covers[id] ?? null,
  querySelector: sel => (sel === 'meta[name="theme-color"]' ? meta : sel === 'dialog.sheet[open]' && sheetOpen ? {} : null),
};

const { createLaneChrome } = await import('../../src/jocs/games/lane/chrome.js');

const lum = hex => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
};

const chrome = createLaneChrome(Object.keys(covers));
const day = lookAtPhase(0), dusk = lookAtPhase(250), night = lookAtPhase(750);

// 1. Before .ready, sync writes CSS edge vars but leaves boot orange on theme-color until .ready flips.
chrome.sync(day, 68, true);
assert.equal(props.get('--edge-top'), '#8fd0f5', 'day sky top edge matches world sky blue');
assert.match(props.get('--edge-bottom'), /^#[0-9a-f]{6}$/);
assert.ok(lum(props.get('--edge-dim-top')) < lum(props.get('--edge-top')), 'dimmed top edge is darker than scene top');
assert.ok(lum(props.get('--edge-dim-bottom')) < lum(props.get('--edge-bottom')), 'dimmed bottom edge is darker than scene bottom');
assert.equal(meta.content, '#e8681c', 'theme-color stays boot orange before .ready');

root.classList.add('ready');
assert.equal(meta.content, '#8fd0f5', 'theme-color switches to the sky edge as soon as .ready lands');

// 2. Non-forced writes throttle rapid updates and tiny steps during runs; force and resize write immediately.
const writesBeforeThrottle = propWrites;
chrome.sync(night, 68, false); // within 250 ms MIN_MS of initial sync
assert.equal(propWrites, writesBeforeThrottle, 'non-forced sync within MIN_MS skips DOM writes');

nowMs += 200;
chrome.sync(night, 68, false); // still within 250 ms MIN_MS
assert.equal(propWrites, writesBeforeThrottle, 'non-forced sync at 200 ms still skips DOM writes');

nowMs += 100;
chrome.sync(lookAtPhase(1), 68, false); // still flat day sky, delta < COLOR_STEP
assert.equal(propWrites, writesBeforeThrottle, 'tiny colour delta under COLOR_STEP skips DOM writes');

chrome.sync(night, 68, false);
assert.ok(propWrites > writesBeforeThrottle, 'real day-to-night shift after MIN_MS updates DOM');
const nightTop = props.get('--edge-top'), nightBottom = props.get('--edge-bottom');
assert.ok(lum(nightTop) < 60, `night sky top edge (${nightTop}) is dark`);
assert.equal(meta.content, nightTop, 'theme-color tracks the night sky');
chrome.sync({ ...night, lamps: 0 }, 68, true);
assert.ok(lum(nightBottom) > lum(props.get('--edge-bottom')), `night road bottom edge (${nightBottom}) includes streetlamp spill`);
chrome.sync(night, 68, true);

const writesBeforeForce = propWrites;
chrome.sync(dusk, 68, true); // immediate forced sync (e.g. resetTime / snap) bypasses MIN_MS
assert.ok(propWrites > writesBeforeForce, 'forced sync writes without waiting for MIN_MS');
const duskTop = props.get('--edge-top');
assert.notEqual(duskTop, nightTop, 'dusk sky has its own top edge colour');

const writesBeforeResize = propWrites;
chrome.resize(78); // wider FOV samples a higher band of the dusk sky gradient
assert.ok(propWrites > writesBeforeResize, 'resize() forces a fresh edge sync for the new FOV');
assert.notEqual(props.get('--edge-top'), duskTop, 'wider FOV shifts the sampled sky band at dusk');

// 3. Dimming covers, unblurred #end-menu.shot, open <dialog class="sheet">, and wrong-orient precedence.
const activeTop = props.get('--edge-top'), activeDimTop = props.get('--edge-dim-top');
covers['pause-menu'].hidden = false;
assert.equal(root.hasAttribute('data-dim'), true, 'opening pause-menu sets data-dim');
assert.equal(meta.content, activeDimTop, 'dimming cover switches theme-color to --edge-dim-top');

covers['pause-menu'].hidden = true;
assert.equal(root.hasAttribute('data-dim'), false, 'closing pause-menu clears data-dim');
assert.equal(meta.content, activeTop, 'closing dimming cover restores scene theme-color');

covers['end-menu'].classList.add('shot');
covers['end-menu'].hidden = false;
assert.equal(root.hasAttribute('data-dim'), false, '#end-menu.shot does not dim the culprit camera');
assert.equal(meta.content, activeTop, '#end-menu.shot keeps the scene theme-color');

covers['end-menu'].classList.remove('shot');
assert.equal(root.hasAttribute('data-dim'), true, 'plain #end-menu (time up) dims the scene');
assert.equal(meta.content, activeDimTop, 'plain #end-menu uses --edge-dim-top');
covers['end-menu'].hidden = true;

sheetOpen = true;
notify(body, 'open');
assert.equal(root.hasAttribute('data-sheet-dim'), true, 'open dialog.sheet sets data-sheet-dim');
assert.equal(meta.content, activeDimTop, 'open dialog.sheet switches theme-color to --edge-dim-top');

body.classList.add('wrong-orient');
assert.equal(meta.content, '#262a33', 'wrong-orient overrides both scene and dim theme-color with rotate bg');

body.classList.remove('wrong-orient');
assert.equal(meta.content, activeDimTop, 'leaving wrong-orient restores the active dim theme-color');

sheetOpen = false;
notify(body, 'open');
assert.equal(root.hasAttribute('data-sheet-dim'), false, 'closing dialog.sheet clears data-sheet-dim');
assert.equal(meta.content, activeTop, 'closing dialog.sheet restores scene theme-color');

console.log('lane chrome: boot orange, day/night sky & road sync, throttling, dim/shot/rotate precedence ok');
