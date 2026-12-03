// Leaving the page (packages/plassa/src/page-leave.js): hidden, window blur (even when WebKit still reports
// document.hasFocus() true during Control Centre / system overlays), pagehide and freeze all trigger the leave hook;
// returning to active or a child element's blur does not.
import assert from 'node:assert/strict';

let focused = true;
globalThis.document = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => focused });
const win = new EventTarget();
globalThis.addEventListener = win.addEventListener.bind(win);

const { pageActive, onPageLeave } = await import('../src/page-leave.js');

let leaves = 0;
onPageLeave(() => { leaves++; });

// iOS Safari / WebKit: Control Centre or system overlay fires window blur while document.hidden stays false
// and document.hasFocus() can still report true synchronously.
assert.equal(pageActive(), true, 'starts active');
win.dispatchEvent(new Event('blur'));
assert.equal(leaves, 1, 'window blur pauses even when document.hasFocus() is still true');

// A child element blur must not trigger a page leave (even if synthetically bubbled).
const child = Object.assign(new Event('blur', { bubbles: true }));
Object.defineProperty(child, 'target', { value: { tagName: 'BUTTON' } });
win.dispatchEvent(child);
assert.equal(leaves, 1, 'non-window blur target is ignored');

// Window blur with focus already lost.
focused = false;
win.dispatchEvent(new Event('blur'));
assert.equal(leaves, 2, 'window blur with hasFocus() false triggers leave');

// Returning focus does not trigger leave.
focused = true;
document.hidden = false;
document.dispatchEvent(new Event('visibilitychange'));
assert.equal(leaves, 2, 'visibilitychange while active does not trigger leave');

// App switch / screen lock: document becomes hidden.
document.hidden = true;
document.dispatchEvent(new Event('visibilitychange'));
assert.equal(leaves, 3, 'visibilitychange hidden triggers leave');

// Returning visible without focus (iOS returning from another tab before a tap).
document.hidden = false;
focused = false;
document.dispatchEvent(new Event('visibilitychange'));
assert.equal(leaves, 4, 'visibilitychange while unfocused triggers leave');

// pagehide (bfcache / iOS navigation).
focused = true;
win.dispatchEvent(new Event('pagehide'));
assert.equal(leaves, 5, 'pagehide triggers leave');

// Page Lifecycle freeze.
document.dispatchEvent(new Event('freeze'));
assert.equal(leaves, 6, 'freeze triggers leave');

console.log('page leave: window blur (with or without hasFocus), visibilitychange, pagehide and freeze ok');
