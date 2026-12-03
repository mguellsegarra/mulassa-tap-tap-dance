// The Gegant de la Porra and the Geganta, Valls's gegants (1947), in the dress they wear since Corpus 2024 (Carlos Morillo and
// Paula Briones's design, sewn by Folk al Biaix): chunky voxels facing the Mulassa (+z), few pieces, each one there to be told
// apart from afar; their torsos in bold blocks, the small embroidery left out (owner, 3 Dec 2026).
// Him: a silver crown with red stones over a red cap, black hair and beard, the porra (a spiked mace) over his right shoulder,
// a yellow-green capelet with a terracotta band and a silver medallion, a navy tunic with Valls's arms, a leather belt, a gold
// tabard, a grey skirt, a green hem with red crosses on gold, a sword in a navy scabbard at his left hand, a red cape edged
// in fur. Her: a gold crown with silver stars over a white veil, two long braids tied in red, a burgundy yoke with a silver
// brooch, a lace bodice, a blue satin sash with its bow and tails, a terracotta skirt with a white embroidered band, a beige
// underskirt, a green damask cape lined in black, a lace handkerchief in her right hand, a pink bouquet in her left.
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { solid } from './solid.js';
import { GOLD, SILVER, LACE, CRIMSON, anchor, face } from './gegants-parts.js';
import { lladrefaves, gegantona } from './gegantons.js';

// a cape open at the front: steps of [y0, y1, half-width], wider toward the ground, each a back and two sides that come round to
// z = front. Inside, the lining; down the opening, an edge w wide; round the foot, hem bands [colour, height] from the ground up.
// Lining, edge and hem sit a hair off the cloth's own planes: no two faces of different colours share one (solid.js)
const CAPE_BACK = -.66;
function cape(v, steps, { cloth, lining, edge, w, hem, front }) {
  const mid = (front + CAPE_BACK) / 2, deep = front - CAPE_BACK;
  for (const [y0, y1, hw] of steps) {
    const h = y1 - y0;
    v.box(0, y0, CAPE_BACK, hw * 2, h, .12, cloth, 0).box(0, y0, CAPE_BACK + .08, hw * 2 - .6, h - .01, .02, lining, 0);
    for (const s of [-1, 1]) {
      v.box(s * (hw - .15), y0, mid, .3, h, deep, cloth, 0).box(s * (hw - .315), y0, mid, .03, h - .01, deep, lining, 0);
      v.box(s * (hw - .32 + w / 2), y0 - .02, front, w, h, .06, edge, 0);
    }
  }
  let [y, , hw] = steps[0];
  for (const [colour, h] of hem) {
    v.box(0, y, CAPE_BACK, hw * 2 + .02, h, .14, colour, 0);
    for (const s of [-1, 1]) v.box(s * (hw - .15), y, mid, .32, h, deep + .02, colour, 0);
    y += h;
  }
}

function porra() { // the Gegant de la Porra
  const v = new Vox(), skin = '#d4a07a', hair = '#16110f', navy = '#1f2e52', lime = '#b3c13a', terra = '#c96a4a', damask = '#c79a3c', cream = '#efe2b4';
  const grey = '#6c7079', red = '#b3202c', fur = '#5b3a26', leather = '#5a3b28';
  // the hem: green, a gold band of red crosses in green medallions with navy between them, green; the grey skirt over it
  v.box(0, 0, 0, 1.42, .14, 1.22, lime, .02).box(0, .14, 0, 1.4, .4, 1.2, GOLD, .02).box(0, .54, 0, 1.42, .1, 1.22, lime, .02);
  for (const x of [-.48, -.16, .16, .48]) v.box(x, .22, .6, .22, .24, .02, '#2f7a4a', 0).box(x, .31, .6, .16, .06, .04, CRIMSON, 0).box(x, .26, .6, .06, .16, .04, CRIMSON, 0);
  for (const x of [-.32, 0, .32]) v.box(x, .2, .6, .06, .28, .02, navy, 0);
  v.box(0, .64, 0, 1.34, .62, 1.14, grey, .03);
  // the gold tabard over the grey, a pale band along its foot; the leather belt
  v.box(0, 1.26, 0, 1.36, 1.0, 1.16, damask, .02).box(0, 1.2, 0, 1.38, .1, 1.2, cream, 0).box(0, 2.26, 0, 1.4, .2, 1.2, leather, .02);
  // the navy tunic with Valls's arms, large: a red lozenge crossed in white
  v.box(0, 2.46, 0, 1.24, .74, 1.06, navy, .02);
  [.1, .22, .34, .46, .34, .22, .1].forEach((w, k) => v.box(0, 2.5 + k * .065, .53, w, .065, .02, CRIMSON, 0));
  v.box(0, 2.7, .53, .36, .055, .04, LACE, 0);
  // the sword at his left: a silver hilt under his hand, a navy scabbard tipped in gold
  v.box(.3, .74, .64, .12, 1.18, .1, '#27407e', 0).box(.3, .74, .64, .14, .26, .12, GOLD, 0);
  v.box(.3, 1.92, .64, .46, .08, .1, SILVER, 0).box(.3, 2.26, .7, .1, .1, .1, GOLD, 0);
  // the arms: navy sleeves, and the wide hanging sleeves, lined in brown, edged in gold
  for (const s of [-1, 1]) {
    v.box(s * .74, 1.96, .05, .3, 1.15, .44, navy, .02);
    v.box(s * .78, 1.5, .14, .34, .5, .4, '#5a4636', .03).box(s * .78, 1.44, .14, .38, .06, .42, GOLD, 0);
  }
  v.box(.54, 2.0, .45, .4, .22, .3, navy, 0).box(.47, 1.97, .71, .08, .28, .28, LACE, 0).box(.3, 1.99, .71, .26, .26, .26, skin, 0); // his left hand on the hilt
  // his right up at his shoulder with the porra, forward of his chest: the lantern hangs clear
  v.box(-.66, 2.62, .45, .36, .24, .3, navy, 0).box(-.74, 2.64, .74, .08, .3, .28, LACE, 0).box(-.57, 2.66, .74, .26, .26, .26, skin, 0);
  // the red cape from under the capelet to the ground, round his arms, edged in fur
  cape(v, [[0, 1.1, 1.2], [1.1, 2.2, 1.12], [2.2, 3.1, 1.04]], { cloth: red, lining: '#8c1822', edge: fur, w: .16, hem: [[fur, .16]], front: .3 });
  // the capelet over his shoulders, drooping at their ends: a terracotta band, yellow-green up to the neck, the silver
  // medallion at his chest
  v.box(0, 3.1, 0, 2.2, .14, 1.24, terra, .02).box(0, 3.24, 0, 1.96, .14, 1.14, lime, .02).box(0, 3.38, 0, 1.4, .1, .8, lime, .02);
  for (const s of [-1, 1]) v.box(s * 1.04, 2.97, 0, .2, .14, 1.26, terra, .02);
  v.box(0, 3.05, .63, .26, .26, .04, GOLD, 0).box(0, 3.1, .64, .16, .16, .04, '#eceef2', 0);
  // neck, head, the long black hair and the full beard
  v.box(0, 3.4, 0, .32, .16, .32, skin, 0).box(0, 3.5, 0, .86, .96, .78, skin, .01);
  v.box(0, 3.2, -.36, 1.0, 1.32, .26, hair, 0);
  for (const s of [-1, 1]) v.box(s * .47, 3.2, -.05, .12, 1.27, .66, hair, 0);
  v.box(0, 4.34, 0, .92, .16, .84, hair, 0);
  v.box(0, 3.26, .36, .8, .54, .14, hair, 0).box(0, 3.76, .4, .44, .08, .06, hair, 0);
  face(v, 3.5, .4, { brow: hair, lip: '#7a2a22', nose: '#c4906a' });
  // the crown: the red cap and its rolled rim, a silver band with Valls's roundel, eight points each tipped with a red stone
  v.box(0, 4.43, 0, 1.02, .1, .92, red, .02).box(0, 4.52, 0, .94, .22, .86, SILVER, .02).box(0, 4.74, 0, .7, .24, .62, '#8c1822', .02);
  v.box(0, 4.56, .43, .14, .14, .02, CRIMSON, 0).box(0, 4.61, .43, .12, .04, .04, LACE, 0);
  for (const x of [-.39, 0, .39]) for (const z of [-.36, 0, .36]) {
    if (x || z) v.box(x, 4.74, z, .16, .16, .14, SILVER, 0).box(x, 4.9, z, .1, .12, .1, SILVER, 0).box(x, 5.02, z, .08, .08, .08, CRIMSON, 0);
  }
  // the porra: a spiked mace over his right shoulder, its head up beside his own; mid grey, so it reads against the sky
  const g = new THREE.Group(), rod = new Vox(), metal = '#a7adb6', spike = '#5f6670';
  rod.box(0, 0, 0, .12, 1.5, .12, metal, 0).box(0, -.1, 0, .16, .12, .16, spike, 0);
  rod.box(0, 1.34, 0, .56, .44, .44, metal, 0).box(0, 1.28, 0, .44, .56, .44, metal, 0).box(0, 1.34, 0, .44, .44, .56, metal, 0);
  const spikes = [[.34, 1.56, 0], [-.34, 1.56, 0], [0, 1.9, 0], [0, 1.56, .34], [0, 1.56, -.34], [.22, 1.8, .22], [-.22, 1.8, .22],
    [.22, 1.8, -.22], [-.22, 1.8, -.22], [.22, 1.32, .22], [-.22, 1.32, .22]];
  for (const [x, y, z] of spikes) rod.box(x, y - .06, z, .12, .12, .12, spike, 0);
  const mace = solid(rod);
  mace.position.set(-.57, 2.78, .78); // its butt inside the fist: the lantern hangs under it
  mace.rotation.set(-.12, 0, .42); // clear of the capelet's corner
  g.add(solid(v), mace);
  return { g, hand: anchor(g, -.57, 2.66, .86) }; // the lantern's cord over the fist, ahead of the porra's butt
}

function geganta() {
  const v = new Vox(), skin = '#f0cdb0', hair = '#5c3b24', plait = '#8a6238', twist = '#6b4a2c', wine = '#8c2236', white = '#f6f2ea', coral = '#d4644c', fold = '#b9503c';
  const beige = '#d9c096', trim = '#8ea2ba', satin = '#5d8db4', shade = '#4a7aa3', green = '#7fa650', scroll = '#55833c', star = '#e3e6ec', ink = '#17151a', pink = '#e88fb0';
  // the beige underskirt hemmed in terracotta; over it the white embroidered band, red and gold, and its fringe
  v.box(0, 0, 0, 1.46, .6, 1.26, beige, .02).box(0, 0, 0, 1.48, .12, 1.28, coral, 0).box(0, .12, 0, 1.48, .04, 1.28, trim, 0);
  v.box(0, .6, 0, 1.4, .36, 1.2, white, .02).box(0, .6, 0, 1.42, .05, 1.22, trim, 0).box(0, .915, 0, 1.42, .05, 1.22, trim, 0);
  for (const x of [-.44, 0, .44]) v.box(x, .7, .6, .2, .12, .02, '#d9534a', 0).box(x, .82, .6, .1, .05, .02, '#d9534a', 0);
  for (const x of [-.63, -.22, .22, .63]) v.box(x, .7, .6, .12, .14, .02, GOLD, 0).box(x, .74, .6, .06, .06, .04, '#4f74ad', 0);
  for (let x = -.63, k = 0; x < .66; x += .14, k++) v.box(x, .52, .64, .07, .09, .04, k % 2 ? coral : trim, 0);
  // the terracotta skirt and its folds
  v.box(0, .96, 0, 1.3, 1.34, 1.12, coral, .02);
  for (const x of [-.56, .24, .4, .56]) v.box(x, 1.0, .56, .04, 1.2, .02, fold, 0);
  // the bodice, in a few bold pieces: plain grey-rose lace (cloth, never a pale face under her own) under the burgundy yoke and
  // its silver clasp
  v.box(0, 2.3, 0, 1.12, .9, .98, '#c9bcc3', .02).box(0, 2.76, 0, 1.14, .56, 1.0, wine, .02);
  v.box(0, 3.02, .5, .14, .14, .04, SILVER, 0).box(0, 3.32, 0, .46, .05, .46, white, 0);
  // the blue satin sash, its bow at her right and its two tails
  v.box(0, 2.2, 0, 1.32, .2, 1.14, satin, .02);
  v.box(-.26, 2.17, .6, .14, .26, .1, shade, 0).box(-.44, 2.19, .6, .22, .24, .06, '#76a3c8', 0).box(-.08, 2.19, .6, .22, .24, .06, '#76a3c8', 0);
  v.box(-.18, 1.4, .6, .2, .78, .04, satin, 0).box(-.4, 1.72, .6, .14, .46, .04, shade, 0);
  // white sleeves; her right forearm forward with the lace handkerchief (behind the fist: the lantern hangs ahead of it)
  for (const s of [-1, 1]) v.box(s * .6, 1.9, .06, .2, 1.27, .4, white, .02);
  v.box(-.72, 2.12, .5, .26, .24, .36, white, .02).box(-.72, 2.12, .8, .24, .24, .2, skin, 0);
  v.box(-.72, 1.82, .73, .3, .32, .04, white, 0).box(-.72, 1.66, .73, .16, .16, .04, white, 0);
  // her left hand with the pink bouquet and its ribbons
  v.box(.6, 1.9, .46, .24, .24, .24, skin, 0);
  for (const [x, y, z, c] of [[.5, 2.14, .6, pink], [.7, 2.16, .58, '#d86a94'], [.6, 2.28, .62, pink]]) v.box(x, y, z, .18, .15, .16, c, .03);
  v.box(.54, 1.3, .6, .07, .62, .04, CRIMSON, 0).box(.64, 1.4, .6, .07, .52, .04, white, 0);
  // the green damask cape, wider toward the ground, lined in black, a white cord down its edges and round its foot
  const steps = [[.5, 1.3, 1.18], [1.3, 2.1, 1.08], [2.1, 2.8, .98], [2.8, 3.32, .9]], front = .3;
  cape(v, steps, { cloth: green, lining: ink, edge: white, w: .07, hem: [[ink, .08], [white, .06]], front });
  for (const [y0, y1, hw] of steps) for (let y = y0 + .2, r = 0; y < y1 - .16; y += .26, r++) { // the damask's darker scrolls, row by row
    for (const s of [-1, 1]) {
      const x = s * (hw - .09 - (r % 2) * .06);
      v.box(x, y, front, .08, .1, .02, scroll, 0).box(x - s * .05, y + .1, front, .08, .08, .02, scroll, 0);
      v.box(s * hw, y, -.3 + (r % 2) * .3, .02, .16, .1, scroll, 0);
    }
    for (let x = -hw + .35 + (r % 2) * .3; x < hw - .2; x += .6) v.box(x, y, CAPE_BACK - .06, .1, .16, .02, scroll, 0);
  }
  // neck, head, her brown hair parted under the veil, earrings; the two long braids from under it, out by her sleeves, tied in red
  v.box(0, 3.3, 0, .3, .2, .3, skin, 0).box(0, 3.46, 0, .82, .96, .76, skin, .01);
  v.box(0, 4.32, 0, .86, .12, .8, hair, 0);
  for (const s of [-1, 1]) {
    v.box(s * .43, 3.7, .12, .06, .64, .54, hair, 0).box(s * .46, 3.6, .3, .06, .12, .06, SILVER, 0);
    v.box(s * .52, 3.3, .42, .12, .18, .28, plait, 0);
    for (let k = 0; k < 3; k++) v.box(s * .52, 2.62 + k * .25, .56, .14, .25, .12, k % 2 ? twist : plait, 0);
    v.box(s * .52, 2.54, .57, .2, .08, .14, CRIMSON, 0).box(s * .52, 2.38, .56, .1, .16, .1, plait, .03);
  }
  face(v, 3.46, .39, { brow: hair, lip: '#c0283c', nose: '#e6bd9e' });
  // the white veil from under the crown, wider step by step down to her shoulders (open round her neck), a point down each,
  // a fall down her back
  for (const [y0, y1, hw] of [[4.1, 4.5, .57], [3.8, 4.1, .65], [3.56, 3.8, .75]]) v.box(0, y0, -.16, hw * 2, y1 - y0, .76, white, .02);
  v.box(0, 3.32, -.36, 1.74, .24, .36, white, .02).box(0, 2.82, -.76, 1.5, .54, .08, white, 0).box(0, 2.52, -.76, 1.0, .3, .08, white, 0);
  for (const s of [-1, 1]) {
    v.box(s * .54, 3.32, .06, .66, .24, .48, white, .02);
    v.box(s * .71, 3.2, .3, .42, .14, .1, white, 0).box(s * .8, 3.06, .3, .24, .14, .1, white, 0).box(s * .86, 2.94, .3, .12, .12, .1, white, 0);
  }
  // the crown: a gold band with Valls's roundel and pearls, a red cushion, five silver stars on their stems
  v.box(0, 4.5, 0, .9, .26, .84, GOLD, .02).box(0, 4.76, 0, .6, .1, .56, '#a8242e', .02);
  v.box(0, 4.56, .42, .14, .14, .02, CRIMSON, 0).box(0, 4.61, .42, .12, .04, .04, white, 0);
  for (const x of [-.34, -.2, .2, .34]) v.box(x, 4.6, .42, .06, .06, .03, white, 0);
  for (const [x, z, h] of [[-.32, .3, .3], [0, .32, .56], [.32, .3, .38], [-.18, -.2, .62], [.2, -.2, .46]]) {
    v.box(x, 4.76, z, .05, h + .17, .05, star, 0).box(x, 4.7 + h, z, .12, .12, .12, star, 0);
    v.box(x, 4.73 + h, z, .34, .06, .06, star, 0).box(x, 4.73 + h, z, .06, .06, .34, star, 0);
  }
  const g = new THREE.Group();
  g.add(solid(v));
  return { g, hand: anchor(g, -.72, 2.12, .9) };
}

// The pair, a lane apart (half: each one's x, in their own units, so that sized they stand on the two lanes), turning and swaying
export function gegants(half) {
  const g = new THREE.Group(), a = new THREE.Group(), b = new THREE.Group(), him = porra(), her = geganta();
  a.add(him.g);
  b.add(her.g);
  a.position.x = -half;
  b.position.x = half;
  g.add(a, b);
  return {
    g, lanterns: [{ hand: him.hand, width: .24 }, { hand: her.hand, width: .24 }],
    tick(t) {
      a.rotation.z = Math.sin(t * 3) * .05;
      b.rotation.z = Math.sin(t * 3 + 1) * .05;
      a.rotation.y = Math.sin(t * 1.5) * .3;
      b.rotation.y = -a.rotation.y;
    },
  };
}

// One of them alone in its lane, swaying as in the pair: k, a phase so two apart never sway together
const dancing = (build, k, width) => () => {
  const g = new THREE.Group(), { g: body, hand } = build();
  g.add(body);
  return { g, lanterns: [{ hand, width }], tick: t => { g.rotation.z = Math.sin(t * 3 + k) * .05; g.rotation.y = Math.sin(t * 1.5 + k) * .3; } };
};
export const ALONE = { gegant: dancing(porra, 0, .24), geganta: dancing(geganta, 1, .24), lladrefaves: dancing(lladrefaves, 2, .2), gegantona: dancing(gegantona, 3, .2) };
