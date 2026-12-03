// A tap that leaves the page unlocks no audio (packages/plassa/src/gesture.js): its music would sound a moment and be cut.
import assert from 'node:assert/strict';

const win = new EventTarget();
globalThis.addEventListener = win.addEventListener.bind(win);
const { onEveryGesture } = await import('../src/gesture.js');
let n = 0;
onEveryGesture(() => n++);
const tap = (type, leaves) => { const e = new Event(type); Object.defineProperty(e, 'target', { value: { closest: sel => (leaves && sel.includes(leaves) ? {} : null) } }); win.dispatchEvent(e); };

tap('pointerdown', false); tap('touchend', false); tap('keydown', false);
assert.equal(n, 3, 'every tap or key on the page counts');
for (const leaves of ['a[href]', '[data-leaves]']) { tap('pointerdown', leaves); tap('touchend', leaves); tap('keydown', leaves); }
assert.equal(n, 3, 'a link or a data-leaves button unlocks nothing');
console.log('gesture ok');
