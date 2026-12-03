// Lane's kid-friendly crash effect (crash-fx.js): dust + festive confetti at impact, no red hues,
// no full-screen layer left on screen, and a soft cream fade only under prefers-reduced-motion.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createCrashFx, CRASH_CONFETTI, CRASH_DUST, CRASH_CREAM } from '../../src/jocs/games/lane/crash-fx.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const style = readFileSync(resolve(root, 'src/jocs/games/lane/style.css'), 'utf8');
const html = readFileSync(resolve(root, 'jocs/lane/index.html'), 'utf8');

function isRedHue(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  assert.ok(m, `expected 6-digit hex colour, got ${hex}`);
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < .18) return false; // neutral cream/sand/white
  const h = ((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  return h < 20 || h >= 335; // red / crimson / blood hues
}

// 1. No red in the crash palette or #flash CSS
for (const hex of [CRASH_CREAM, ...CRASH_CONFETTI, ...CRASH_DUST]) {
  assert.equal(isRedHue(hex), false, `crash palette colour ${hex} must not be red`);
}
assert.doesNotMatch(style, /#ff4d3d/i, 'the old red #flash background is gone from style.css');
const flashRule = style.match(/#flash\s*\{[^}]*\}/)?.[0] ?? '';
assert.ok(flashRule.includes(CRASH_CREAM), `#flash uses warm cream (${CRASH_CREAM}) for reduced-motion`);
assert.ok(html.includes('id="flash"') && /id="flash"[^>]*\bhidden\b/.test(html), '#flash starts hidden in HTML');

// 2. Normal motion: dust + confetti in 3D, #flash stays hidden, 3D group hides once spent
let reduced = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, 1, .5, 260);
const camBase = new THREE.Vector3(0, 5.2, 8.8);
camera.position.copy(camBase);
const player = new THREE.Group();
player.position.set(0, 0, 1.4);

let activeAnim = null;
const flashEl = {
  hidden: true,
  animate(keyframes, opts) {
    activeAnim = { keyframes, opts, cancelled: false, onfinish: null, cancel() { this.cancelled = true; } };
    return activeAnim;
  },
};

const fx = createCrashFx({ scene, camera, player, flashEl, camBase, isReduced: () => reduced });
assert.equal(fx.active, false, '3D burst starts hidden');

fx.warm(true);
assert.equal(fx.active, true, 'warm(true) exposes burst for boot shader compilation');
fx.warm(false);
assert.equal(fx.active, false, 'warm(false) hides burst after warmup');

fx.trigger();
assert.equal(fx.active, true, 'trigger activates dust + confetti in normal motion');
assert.equal(flashEl.hidden, true, 'normal crash never shows full-screen #flash');
fx.tick(.15);
assert.equal(fx.active, true, 'particles remain active mid-burst');
fx.tick(1.5);
assert.equal(fx.active, false, '3D burst hides itself once all particles expire');
assert.equal(flashEl.hidden, true, 'no full-screen layer left visible after normal crash');

// 3. Reduced motion: soft cream fade only, no particles, no camera shake, cleans up on finish and clear
reduced = true;
camera.position.copy(camBase);
fx.trigger();
assert.equal(fx.active, false, 'reduced motion skips 3D particle burst');
assert.equal(flashEl.hidden, false, 'reduced motion shows soft cream fade while animating');
assert.ok(activeAnim && activeAnim.opts.duration > 0, 'reduced motion animates opacity cleanly');
fx.tick(.12);
assert.deepEqual(camera.position.toArray(), camBase.toArray(), 'reduced motion keeps camera steady');
activeAnim.onfinish();
assert.equal(flashEl.hidden, true, '#flash hides immediately when reduced-motion fade ends');

fx.trigger();
assert.equal(flashEl.hidden, false);
fx.clear();
assert.equal(flashEl.hidden, true, 'clear() hides #flash and cancels any in-flight fade');
assert.equal(activeAnim.cancelled, true, 'clear() cancels active Web Animation');

console.log('lane crash-fx: no red hues, no lingering layers, reduced-motion fade ok');
