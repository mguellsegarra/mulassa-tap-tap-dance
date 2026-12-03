// Plassa's tap-to-start prompt (tap-start.js): prepareTap mounts #tap-start inert under the boot cover so early taps
// cannot dismiss it before arm(); arming accepts one tap/click, swaps sp-home -> sp-in, FLIP-glides the title and fires onIn.
import assert from 'node:assert/strict';
import { prepareTap, waitForTap } from '../src/tap-start.js';

const winEvents = new EventTarget();
const frames = [], timeouts = [], resizeObservers = [];

class FakeResizeObserver {
  constructor(cb) { this.cb = cb; this.disconnected = false; resizeObservers.push(this); }
  observe(el) { this.observed = el; }
  disconnect() { this.disconnected = true; }
}

const makeBody = () => {
  const classes = new Set();
  return {
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c),
      replace: (a, b) => { if (classes.delete(a)) classes.add(b); },
    },
  };
};

const makeButton = () => {
  const target = new EventTarget();
  let finishFade;
  return Object.assign(target, {
    removed: false,
    cancelled: false,
    remove() { this.removed = true; },
    animate() {
      return {
        finished: new Promise(r => { finishFade = r; }),
        cancel() { target.cancelled = true; },
      };
    },
    finishFade: () => finishFade?.(),
  });
};

globalThis.addEventListener = winEvents.addEventListener.bind(winEvents);
globalThis.requestAnimationFrame = cb => frames.push(cb);
globalThis.setTimeout = (cb, ms) => timeouts.push({ cb, ms });
globalThis.ResizeObserver = FakeResizeObserver;

// 1. prepareTap keeps #tap-start inert and ignores taps until arm() is called
let createdBtn;
const appended = [];
globalThis.document = {
  body: makeBody(),
  createElement: tag => { assert.equal(tag, 'button'); return (createdBtn = makeButton()); },
};

const titleAnims = [];
let titleRect = { left: 10, top: 20, width: 200 };
const title = {
  getBoundingClientRect: () => titleRect,
  animate: (kf, opts) => { titleAnims.push({ kf, opts }); },
};

let goCalls = 0, inCalls = 0;
const arm = prepareTap({
  label: 'Toca per jugar',
  onGo: () => goCalls++,
  into: { append: el => appended.push(el) },
  title,
  onIn: () => inCalls++,
});

assert.equal(appended[0], createdBtn, 'prepareTap appends #tap-start immediately for pre-boot paint');
assert.equal(createdBtn.id, 'tap-start');
assert.equal(createdBtn.inert, true, '#tap-start stays inert before arm()');
assert.equal(document.body.classList.contains('sp-home'), true, 'sp-home is active before arm()');

winEvents.dispatchEvent(new Event('pointerup'));
createdBtn.dispatchEvent(new Event('click'));
assert.equal(goCalls, 0, 'taps and clicks before arm() are ignored');

// 2. arm() enables the button, runs onGo once, fades, FLIP-animates the title, and calls onIn
arm();
assert.equal(createdBtn.inert, false, 'arm() clears inert on #tap-start');

winEvents.dispatchEvent(new Event('pointerup'));
createdBtn.dispatchEvent(new Event('click')); // second trigger must be ignored
assert.equal(goCalls, 1, 'a tap fires onGo once');

frames.shift()();
createdBtn.finishFade();
await Promise.resolve();

assert.equal(createdBtn.removed, true, '#tap-start is removed after its fade');
assert.equal(document.body.classList.contains('sp-home'), false);
assert.equal(document.body.classList.contains('sp-in'), true, 'sp-home transitions to sp-in');

titleRect = { left: 40, top: 8, width: 100 };
resizeObservers.at(-1).cb();
assert.equal(resizeObservers.at(-1).disconnected, true, 'ResizeObserver disconnects after the first post-layout pass');
assert.equal(titleAnims.length, 1, 'title runs one FLIP animation');
assert.match(titleAnims[0].kf[0].transform, /translate\(-30px, 12px\) scale\(2\)/, 'FLIP transform maps splash rect to home rect');

assert.equal(inCalls, 0, 'onIn waits for the home fade-in timer');
timeouts.shift().cb();
assert.equal(document.body.classList.contains('sp-in'), false, 'sp-in clears after fade-in');
assert.equal(inCalls, 1, 'onIn fires once the home is in');

// 3. waitForTap immediately mounts and arms
document.body = makeBody();
waitForTap({ label: 'Play', onGo: () => goCalls++, into: { append() {} }, title });
assert.equal(createdBtn.inert, false, 'waitForTap arms #tap-start immediately');
assert.equal(document.body.classList.contains('sp-home'), true);

// A tap through an outgoing loading cover unlocks the game at once. Its menu can wait for that cover to paint.
const cover = Promise.withResolvers();
let unlocked = false;
waitForTap({ label: 'Play', onGo: () => { unlocked = true; }, into: { append() {} }, title, uncovered: () => cover.promise });
createdBtn.dispatchEvent(new Event('click'));
assert.ok(unlocked);
frames.shift()();
createdBtn.finishFade();
await new Promise(setImmediate);
assert.ok(document.body.classList.contains('sp-home'));
cover.resolve();
await new Promise(setImmediate);
assert.ok(document.body.classList.contains('sp-in'));

console.log('tap-start: prepareTap deferred arming, once-only tap, FLIP glide and waitForTap ok');
