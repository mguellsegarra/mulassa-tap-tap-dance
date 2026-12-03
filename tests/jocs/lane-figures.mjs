// Lane's road figures: every kind the rules bring has its figure, and none of them, nor the campanar, flickers.
// A flicker is two boxes of different colours in one mesh whose faces lie on one plane, point the same way and overlap: the
// GPU draws one or the other as the figure turns (z-fighting: the Nans, the Gegants' faces, the campanar's top, 1 Dec 2026).
// Checked on the merged geometry each mesh is made of (after solid.js has stepped the details out).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vox } from '../../src/scene/models/voxel.js';
import { KINDS, BUMP_KINDS } from '../../src/jocs/games/lane/rules.js';
import { EPICS } from '../../src/jocs/games/lane/epics.js';
import { NANS } from '../../src/jocs/games/lane/nans.js';
import { fights } from '../../src/jocs/games/lane/solid.js';

const made = []; // every Vox merged into a mesh while a figure is built
const mesh = Vox.prototype.mesh;
Vox.prototype.mesh = function () { made.push(this); return mesh.call(this); };
const { BUILD, NAMES, createMulassa } = await import('../../src/jocs/games/lane/figures.js');
const { speedAt } = await import('../../src/jocs/games/lane/rules.js');
const { buildCampanar } = await import('../../src/jocs/games/lane/campanar.js');

const GIANTS = ['gegants', 'gegant', 'geganta', 'lladrefaves', 'gegantona', ...EPICS.map(e => e.kind)]; // and Valls's own people
assert.deepEqual(Object.keys(NANS).sort(), [...KINDS].sort(), 'the rules bring the Nans nans.js draws');
for (const kind of [...KINDS, ...BUMP_KINDS, ...GIANTS]) assert.equal(typeof BUILD[kind], 'function', `${kind} has a figure`);
const ca = JSON.parse(readFileSync(new URL('../../src/jocs/games/lane/locales/ca.json', import.meta.url), 'utf8'));
for (const kind of [...KINDS, ...GIANTS]) assert.ok(NAMES[kind] ?? ca[`figure.${kind}`], `${kind} has a name for the end sheet`);
assert.ok(!BUILD.exalcalde().lanterns?.length, 'the former mayor carries no lantern (owner, 2 Dec 2026)');

function flickers(build) {
  made.length = 0;
  build();
  return made.flatMap(v => fights(v)).map(([a, , ax, side]) => `${'xyz'[ax]}${side === 'hi' ? '+' : '-'} at ${a[side][ax].toFixed(3)}`);
}
for (const kind of [...KINDS, ...GIANTS, ...BUMP_KINDS]) assert.deepEqual(flickers(BUILD[kind]), [], `${kind}: no coplanar faces`);
assert.deepEqual(flickers(() => buildCampanar()), [], 'the campanar: no coplanar faces');
// Her trot keeps its pace however long the page has been open: a run started after minutes of play trots as the first one
// (the phase was time × speed, so a speed change raced it by the time elapsed: legs and tail too fast on a second run).
function hooves(since) {
  const m = createMulassa();
  let n = 0, last = 0;
  for (let i = 0; i < 600; i++) { const p = m.tick(since + i / 60, 1 / 60, speedAt(i / 60), 0); if (Math.sign(p) !== Math.sign(last)) n++; last = p; }
  return n;
}
assert.equal(hooves(300), hooves(0), 'the first 10 s of a run: as many hoof beats after five minutes on the page as at once');
console.log('lane figures: every kind drawn; figures, bumps and campanar free of coplanar faces');
