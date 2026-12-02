// What lies right across the road, as in Valls's streets: nothing to dodge. She bumps over the bumps (main.js): a rubber band
// of black and yellow modules, a raised crossing (red ramps up and down with white triangles, a zebra crossing on its flat top)
// and a zebra crossing between two rubber bands. Built flat along the road (+z towards her), as wide as the asphalt (world.js ROAD).
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { solid } from './solid.js';
import { PAS_BAND } from './rules.js';

const WIDE = 8.2, WHITE = '#f4f1e8', RED = '#b8463a'; // the asphalt, edge to edge

// a rubber band at z: black and yellow modules in turn, as the catalogues' (owner, 1 Dec 2026), two reflectors on each
function bandAt(v, z) {
  const modules = 16, w = WIDE / modules;
  for (let i = 0; i < modules; i++) {
    const x = -WIDE / 2 + (i + .5) * w;
    const c = i % 2 ? '#f2c230' : '#1e1c1c';
    v.box(x, 0, z, w - .03, .05, .5, c, .03).box(x, .05, z, w - .03, .03, .3, c, .02); // the module, rounded on top; a thin seam between two
    for (const dz of [-.08, .08]) v.box(x, .08, z + dz, .1, .015, .06, i % 2 ? WHITE : '#f2c230', 0); // its two reflectors, on top
  }
}
function banda() {
  const v = new Vox();
  bandAt(v, 0);
  return { g: solid(v) };
}

function ressalt() {
  const g = new THREE.Group(), ramp = 1.3, top = 3.4, h = .16, slope = Math.atan2(h, ramp), len = Math.hypot(h, ramp);
  const flat = new Vox().box(0, 0, 0, WIDE, h, top, '#8d8680', .02); // the crossing on top, the road's own grey
  for (let x = -WIDE / 2 + .45; x < WIDE / 2; x += 1) flat.box(x + .25, h, 0, .5, .012, top * .8, WHITE, 0);
  g.add(solid(flat));
  for (const s of [1, -1]) { // the ramps, tilted slabs, both with white triangles pointing her way on
    const v = new Vox().box(0, -.06, 0, WIDE, .06, len, RED, .02);
    for (let x = -WIDE / 2 + .7; x < WIDE / 2; x += 1.35) {
      for (let k = 0; k < 5; k++) v.box(x, 0, .3 - k * .15, .7 - k * .14, .012, .15, WHITE, 0); // a triangle in steps, wide end towards her
    }
    const m = solid(v);
    m.position.set(0, h / 2, s * (top / 2 + ramp / 2));
    m.rotation.x = s * slope;
    g.add(m);
  }
  return { g };
}

function pas() { // a zebra crossing with a rubber band just before it on each side, as on the way to the Fornàs
  const v = new Vox();
  for (let x = -WIDE / 2 + .45; x < WIDE / 2; x += 1) v.box(x + .25, 0, 0, .5, .012, 2.6, WHITE, 0);
  for (const s of [1, -1]) bandAt(v, s * PAS_BAND); // she hops on each (rules.js)
  return { g: solid(v) };
}

// a sewer cover badly put back (rules.js CLAVAGUERA): the dark hole with its rim, the iron lid up on one edge, leaning into it
function clavaguera() {
  const g = new THREE.Group(), IRON = '#55555c', R = .42;
  const hole = new Vox().box(0, 0, 0, 1, .03, 1, '#8d8680', .01).box(0, .02, 0, .84, .02, .84, '#141214', 0); // the rim, the hole
  g.add(solid(hole));
  const lid = new Vox();
  for (const [w, d] of [[2 * R, .5 * R], [1.6 * R, 1.6 * R], [.5 * R, 2 * R]]) lid.box(0, 0, 0, w, .05, d, IRON, .01); // a round lid, in steps
  for (const x of [-.24, -.08, .08, .24]) lid.box(x, .03, 0, .035, .015, 1.5 * R, '#7b7b84', 0); // its iron grid
  for (const z of [-.16, 0, .16]) lid.box(0, .03, z, 1.5 * R, .015, .035, '#7b7b84', 0);
  const m = solid(lid);
  m.position.set(.12, .2, -.1);
  m.rotation.set(-.45, 0, .2); // up on its far edge: she sees it standing, a lip to trip on
  g.add(m);
  return { g };
}

export const BUMPS = { banda, ressalt, pas, clavaguera };
