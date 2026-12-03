// The Gegant de la Porra and the Geganta, Valls's gegants (1947), as Valls's own rubber toys show them (Casa Bonifàs),
// the dress they wore until 2024: chunky voxels facing the Mulassa (+z), few pieces, each one there to be told apart from afar.
// Him: a gold crown, black hair and beard, the porra (a spiked silver mace) over his right shoulder, a camel tunic with a
// striped chevron yoke and Valls's arms, dark green sleeves, a gold scalloped hem over grey, a dark green skirt, a sword at his
// left hand, a crimson cape edged in gold. Her: a silver crown on a gold band, two dark braids, white sleeves, a burgundy
// bodice with gold scrolls, a burgundy panel down a gold pleated skirt, a navy cape edged in gold, a white bouquet.
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { solid } from './solid.js';

const GOLD = '#d9a93a', EYE = '#2a1a12';
// where a lantern hangs (lanterns.js): a point at a fist's underside, in the figure's own frame
function anchor(g, x, y, z) {
  const hand = new THREE.Object3D();
  hand.position.set(x, y, z);
  g.add(hand);
  return hand;
}

// a face's front details on a head whose front is at z = f
function face(v, y, f, { brow, lip, nose }) {
  for (const s of [-1, 1]) {
    v.box(s * .17, y + .5, f, .16, .08, .04, '#f6f1ea', 0).box(s * .17, y + .51, f + .01, .08, .06, .04, EYE, 0); // eye, the pupil inside the white's rim
    v.box(s * .17, y + .62, f, .2, .05, .04, brow, 0);
  }
  v.box(0, y + .3, f, .12, .2, .08, nose, 0);
  v.box(0, y + .2, f, .2, .05, .04, lip, 0);
}
// a crown: a band with gems and a ring of points; tall: the Geganta's silver one, higher and closed
function crown(v, y, w, { band, top, tall = false }) {
  v.box(0, y, 0, w, .24, w * .9, band, .02);
  for (const [x, c] of [[-.3, '#c0283c'], [0, '#3f9a5a'], [.3, '#c0283c']]) v.box(x * w, y + .07, w * .45, .1, .1, .03, c, 0);
  const h = tall ? .5 : .3;
  v.box(0, y + .24, 0, w * .86, h * .5, w * .78, top, .02);
  for (const [x, z] of [[-.4, .4], [0, .42], [.4, .4], [-.42, 0], [.42, 0], [-.4, -.4], [0, -.42], [.4, -.4]]) v.box(x * w, y + .24, z * w * .9, .14, h, .12, top, 0);
  if (!tall) for (const x of [-.4, 0, .4]) v.box(x * w, y + .24 + h, w * .38, .1, .1, .1, '#c0283c', 0); // a stone on each front point
}

function porra() { // the Gegant de la Porra
  const v = new Vox(), skin = '#d4a07a', hair = '#16110f', camel = '#c9a56a', green = '#3f4a26', cape = '#7e1626', grey = '#8d9098';
  // the dark green skirt with a gold ornament and gold hem, the grey band and the tunic's gold scallops over it
  v.box(0, 0, 0, 1.3, .08, 1.1, GOLD, 0).box(0, .08, 0, 1.28, 1.02, 1.08, green, .02);
  v.box(0, .3, .55, .26, .3, .02, GOLD, 0).box(0, .38, .56, .12, .14, .02, green, 0);
  v.box(0, 1.1, 0, 1.3, .3, 1.1, grey, .02);
  for (const x of [-.48, -.16, .16, .48]) v.box(x, 1.28, .56, .24, .2, .03, GOLD, 0);
  // the camel tunic with a gold scroll, the belt, the striped chevron yoke, Valls's arms on a gold pendant
  v.box(0, 1.4, 0, 1.24, 1.9, 1.06, camel, .02).box(0, 1.4, 0, 1.28, .12, 1.1, GOLD, 0);
  v.box(-.2, 1.65, .54, .34, .1, .02, GOLD, 0).box(-.28, 1.75, .54, .1, .3, .02, GOLD, 0);
  v.box(0, 2.3, 0, 1.28, .14, 1.1, '#4a1c22', 0);
  for (const x of [-.36, -.12, .12, .36]) v.box(x, 2.32, .56, .1, .1, .02, GOLD, 0);
  for (let k = 0; k < 4; k++) v.box(0, 2.62 + k * .16, .54, 1.0 - k * .22, .1, .02, k % 2 ? GOLD : '#6b4a2b', 0); // the chevrons, narrowing
  v.box(0, 2.5, .56, .2, .2, .02, GOLD, 0).box(0, 2.54, .57, .12, .12, .02, '#f2ede3', 0).box(0, 2.58, .58, .12, .04, .02, '#c0283c', 0);
  // the sword, held upright by his left hand: a burgundy scabbard banded in gold
  v.box(.3, .7, .62, .12, 1.8, .1, '#4a1c22', 0);
  for (const y of [.7, 1.3, 2.3]) v.box(.3, y, .62, .14, .08, .12, GOLD, 0);
  v.box(.3, 2.5, .62, .3, .08, .1, GOLD, 0).box(.3, 2.58, .62, .1, .2, .1, GOLD, 0);
  // the arms: wide camel sleeves over dark green; his left hand on the sword, his right up at his chest with the porra
  for (const s of [-1, 1]) v.box(s * .82, 1.9, .05, .36, 1.3, .44, camel, .02).box(s * .82, 1.9, .27, .38, .12, .04, GOLD, 0);
  v.box(.3, 2.0, .7, .26, .26, .26, skin, 0).box(.56, 2.0, .45, .4, .22, .3, green, 0);
  v.box(-.56, 2.56, .45, .4, .24, .3, green, 0).box(-.42, 2.6, .74, .26, .26, .26, skin, 0); // forward of his chest: the lantern hangs clear
  // the crimson cape behind him and down his sides, edged and scrolled in gold
  v.box(0, .12, -.62, 1.86, 3.2, .12, cape, .02);
  for (const s of [-1, 1]) v.box(s * .92, .12, -.2, .3, 3.2, .84, cape, .02).box(s * .8, .12, .22, .06, 3.2, .06, GOLD, 0).box(s * 1.075, .5, -.1, .02, .5, .34, GOLD, 0);
  v.box(0, 3.2, 0, 1.56, .2, 1.04, camel, .02); // his shoulders
  // neck, head, the long black hair and the full beard
  v.box(0, 3.4, 0, .32, .16, .32, skin, 0).box(0, 3.5, 0, .86, .96, .78, skin, .01);
  v.box(0, 3.2, -.36, 1.0, 1.32, .26, hair, 0);
  for (const s of [-1, 1]) v.box(s * .47, 3.2, -.05, .12, 1.26, .66, hair, 0);
  v.box(0, 4.34, 0, .92, .16, .84, hair, 0);
  v.box(0, 3.26, .36, .8, .54, .14, hair, 0).box(0, 3.76, .4, .44, .08, .08, hair, 0);
  face(v, 3.5, .4, { brow: hair, lip: '#7a2a22', nose: '#c4906a' });
  crown(v, 4.42, .96, { band: GOLD, top: GOLD });
  // the porra: a spiked mace over his right shoulder, its head up beside his own; mid grey, so it reads against the sky
  const g = new THREE.Group(), rod = new Vox(), metal = '#a7adb6', spike = '#5f6670';
  rod.box(0, 0, 0, .12, 1.5, .12, metal, 0).box(0, -.1, 0, .16, .12, .16, spike, 0);
  rod.box(0, 1.34, 0, .56, .44, .44, metal, 0).box(0, 1.28, 0, .44, .56, .44, metal, 0).box(0, 1.34, 0, .44, .44, .56, metal, 0);
  const spikes = [[.34, 1.56, 0], [-.34, 1.56, 0], [0, 1.9, 0], [0, 1.56, .34], [0, 1.56, -.34], [.22, 1.8, .22], [-.22, 1.8, .22],
    [.22, 1.8, -.22], [-.22, 1.8, -.22], [.22, 1.32, .22], [-.22, 1.32, .22]];
  for (const [x, y, z] of spikes) rod.box(x, y - .06, z, .12, .12, .12, spike, 0);
  const mace = solid(rod);
  mace.position.set(-.44, 2.72, .74); // its butt inside the fist: the lantern hangs under it
  mace.rotation.set(-.25, 0, .5);
  g.add(solid(v), mace);
  return { g, hand: anchor(g, -.42, 2.6, .86) }; // the lantern's cord over the fist, ahead of the porra's butt
}

function geganta() {
  const v = new Vox(), skin = '#f0cdb0', hair = '#2e1e16', gold = '#e2b64a', gold2 = '#c99a32', wine = '#7a1f38', navy = '#22306a', white = '#f6f2ea';
  // the gold pleated skirt (darker pleats), the burgundy panel down its front with a gold scroll
  v.box(0, 0, 0, 1.36, 2.3, 1.16, gold, .02);
  for (const x of [-.56, -.4, .4, .56]) v.box(x, .04, .585, .06, 2.2, .02, gold2, 0);
  v.box(0, .4, .585, .34, 1.9, .02, wine, 0).box(0, .9, .595, .14, .8, .02, GOLD, 0).box(0, .5, .595, .12, .12, .02, white, 0);
  // the burgundy bodice with gold scrolls and its pointed waist, the white blouse at her neck
  v.box(0, 2.3, 0, 1.12, .9, .98, wine, .02).box(0, 2.22, .5, .3, .12, .02, wine, 0);
  for (const s of [-1, 1]) v.box(s * .2, 2.5, .5, .1, .5, .02, GOLD, 0).box(s * .3, 2.84, .5, .18, .08, .02, GOLD, 0);
  v.box(0, 3.1, .3, .7, .16, .3, white, 0);
  // white sleeves; her right hand open, her left with the white bouquet
  for (const s of [-1, 1]) v.box(s * .66, 1.9, .1, .3, 1.24, .4, white, .02);
  v.box(-.66, 1.9, .5, .26, .24, .36, white, .02).box(-.66, 1.88, .78, .24, .24, .2, skin, 0); // her right forearm forward, the lantern's fist
  v.box(.6, 1.9, .42, .24, .24, .24, skin, 0);
  for (const [x, y, z] of [[.56, 1.66, .62], [.72, 1.7, .6], [.62, 1.82, .66], [.5, 1.78, .58]]) v.box(x, y, z, .18, .16, .16, white, .03);
  v.box(.58, 1.62, .66, .1, .1, .1, '#5c8f3a', 0);
  // the navy cape behind and down her sides, edged and scrolled in gold
  v.box(0, .12, -.66, 1.86, 3.2, .12, navy, .02);
  for (const s of [-1, 1]) v.box(s * .9, .12, -.24, .34, 3.2, .8, navy, .02).box(s * .76, .12, .18, .06, 3.2, .06, GOLD, 0).box(s * 1.075, .5, -.16, .02, .6, .36, GOLD, 0);
  v.box(0, 3.16, 0, 1.4, .16, .96, white, .02); // her shoulders
  // neck, head, her dark hair and its two braids down her front, earrings
  v.box(0, 3.3, 0, .3, .2, .3, skin, 0).box(0, 3.46, 0, .82, .96, .76, skin, .01);
  v.box(0, 3.46, -.34, .9, 1.0, .18, hair, 0).box(0, 4.3, 0, .9, .16, .82, hair, 0);
  for (const s of [-1, 1]) {
    v.box(s * .45, 3.7, 0, .08, .7, .7, hair, 0).box(s * .44, 3.66, .2, .06, .1, .06, '#d8dce2', 0);
    for (let k = 0; k < 6; k++) v.box(s * .4, 2.42 + k * .18, .52, .14, .16, .1, k % 2 ? hair : '#4a3226', 0);
  }
  face(v, 3.46, .39, { brow: hair, lip: '#c0283c', nose: '#e6bd9e' });
  crown(v, 4.38, .86, { band: GOLD, top: '#c9ccd2', tall: true });
  const g = new THREE.Group();
  g.add(solid(v));
  return { g, hand: anchor(g, -.66, 1.88, .88) };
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

// The Gegantons de la Ciutat, smaller and big-headed, as Casa Bonifàs's rubber toys show them (the owner's photos, 1 Dec 2026).
// The Lladrefaves (Robafaves): a black face with red lips, white wig curls, a purple tricorn with a black badge, a big white
// lace jabot, a sage green coat with yellow flame-shaped facings and cuffs, a beige waistcoat with purple buttons, long black
// trousers, black hands holding a black whip. The Gegantona: a black face with red lips and gold earrings, black curly hair
// under a white lace cap with a mauve bow, a mauve jacket with yellow flame-shaped facings, a high white lace collar, a pale
// blue front laced with four mauve bows, white lace cuffs, a pink and red bouquet, a pale blue skirt in small flowers with a
// yellow badge and hem.
const BLACK_SKIN = '#2a2220';
function lladrefaves() {
  const v = new Vox(), green = '#6f9a62', yellow = '#ecd23a', purple = '#7a3f7a', lace = '#f4f1ea', beige = '#cbb28a';
  // long black trousers to the shoes, white-soled
  for (const s of [-1, 1]) v.box(s * .2, 0, .1, .3, .08, .44, '#e9e5dd', 0).box(s * .2, .08, .08, .28, .14, .4, '#1a1a1a', 0).box(s * .2, .22, 0, .3, .9, .34, '#1d1b1e', 0);
  // the sage green coat, open on the beige waistcoat and a white shirt, its yellow flame facings down the front
  v.box(0, 1.0, -.04, 1.04, 1.5, .78, green, .02).box(0, .98, 0, 1.08, .1, .82, yellow, 0);
  v.box(0, 1.1, .36, .4, .2, .06, lace, 0).box(0, 1.3, .36, .4, .9, .08, beige, 0);
  for (const y of [1.4, 1.6, 1.8]) v.box(0, y, .41, .08, .06, .02, purple, 0); // its buttons
  for (const s of [-1, 1]) {
    v.box(s * .28, 1.3, .37, .12, 1.18, .08, yellow, 0); // the facings
    for (const [y, w] of [[2.2, .2], [1.95, .16], [1.7, .12]]) v.box(s * (.34 + w / 2), y, .37, w, .12, .06, yellow, 0); // their flames
    v.box(s * .66, 1.56, .04, .3, .9, .36, green, .02).box(s * .66, 1.44, .04, .34, .26, .4, yellow, 0); // sleeves, yellow cuffs
    v.box(s * .62, 1.36, .14, .28, .1, .32, lace, .03); // lace at the wrist
  }
  v.box(-.22, 1.5, .5, .22, .22, .22, BLACK_SKIN, 0).box(.22, 1.5, .42, .22, .22, .22, BLACK_SKIN, 0); // his hands, the lantern's forward
  v.box(.22, 1.46, .54, .06, .54, .06, '#151515', 0).box(.22, .86, .54, .05, .62, .05, '#151515', 0).box(.3, .82, .54, .2, .05, .05, '#151515', 0); // the whip: its handle up, its lash hanging
  // the big white lace jabot, frilled down to his chest
  v.box(0, 1.84, .4, .5, .6, .1, lace, .03).box(0, 2.2, .42, .62, .26, .1, lace, .03);
  v.box(0, 2.46, 0, 1.12, .12, .8, green, .02); // his shoulders
  // the head: black face, red lips, the wig's white curls at the sides and behind
  v.box(0, 2.58, 0, .8, .9, .74, BLACK_SKIN, .01);
  face(v, 2.58, .38, { brow: '#121010', lip: '#d8484a', nose: '#1d1716' });
  for (const s of [-1, 1]) for (const y of [2.66, 2.92]) v.box(s * .45, y, -.04, .16, .24, .5, lace, .02);
  v.box(0, 2.66, -.4, .76, .7, .1, lace, 0);
  // the purple tricorn, its brim turned up all round, a black badge in front
  v.box(0, 3.48, 0, 1.3, .1, 1.1, purple, 0).box(0, 3.58, 0, .86, .3, .76, purple, .02);
  for (const s of [-1, 1]) v.box(s * .62, 3.58, -.06, .1, .22, .9, purple, 0);
  v.box(0, 3.58, .52, .9, .2, .08, purple, 0).box(0, 3.62, .57, .3, .1, .02, '#151515', 0);
  const g = new THREE.Group();
  g.add(solid(v));
  return { g, hand: anchor(g, -.22, 1.5, .62) };
}

function gegantona() {
  const v = new Vox(), mauve = '#9c4a80', yellow = '#ecd23a', blue = '#c9dbe8', lace = '#f4f1ea';
  // the pale blue skirt in small flowers, its yellow hem and the yellow badge in front
  v.box(0, 0, 0, 1.34, .1, 1.14, yellow, 0).box(0, .1, 0, 1.3, 1.3, 1.1, blue, .02); // up into the jacket
  v.box(0, .2, .56, .44, .4, .02, yellow, 0).box(0, .28, .57, .26, .24, .02, blue, 0);
  const sprigs = [[-.45, .82], [-.1, .74], [.4, .8], [-.48, .3], [.46, .4], [-.36, .56], [.34, .14], [-.36, .12], [.1, .7]];
  sprigs.forEach(([x, y], i) => v.box(x, y, .56, .08, .08, .02, ['#e07a9a', '#b5577a', '#7a9a6a'][i % 3], 0));
  for (const s of [-1, 1]) for (const [z, y] of [[.25, .6], [-.2, .8], [.05, .3]]) v.box(s * .66, y, z, .02, .08, .08, '#b5577a', 0);
  // the mauve jacket, its tails behind, the pale blue front laced with mauve bows, the yellow flame facings
  v.box(0, 1.0, 0, 1.4, .46, 1.18, mauve, .02).box(0, 1.4, 0, .98, .96, .8, mauve, .02).box(0, .8, -.5, 1.1, .7, .3, mauve, .02); // flared over the hips
  v.box(0, 1.44, .41, .3, .84, .04, blue, 0);
  for (const y of [1.5, 1.7, 1.9, 2.08]) v.box(0, y, .44, .34, .1, .04, mauve, 0).box(0, y + .02, .47, .08, .06, .02, '#7a3a66', 0);
  for (const s of [-1, 1]) {
    v.box(s * .26, 1.56, .41, .1, .74, .04, yellow, 0);
    for (const [y, w] of [[2.16, .2], [1.94, .14]]) v.box(s * (.31 + w / 2), y, .41, w, .1, .04, yellow, 0);
    v.box(s * .62, 1.5, .04, .3, .86, .38, mauve, .02).box(s * .6, 1.36, .14, .38, .16, .4, lace, .03); // sleeves, lace cuffs
  }
  v.box(.34, 1.42, .68, .22, .22, .22, BLACK_SKIN, 0).box(-.34, 1.42, .4, .22, .22, .22, BLACK_SKIN, 0); // the lantern's hand forward
  v.box(.44, 1.44, .43, .24, .2, .44, mauve, .02); // its forearm
  // the bouquet in her right hand: pink and red roses on white, a pink ribbon
  for (const [x, y, z, c] of [[-.34, 1.66, .5, '#f0a0b4'], [-.44, 1.74, .44, '#c8362e'], [-.22, 1.76, .5, '#f0a0b4'], [-.36, 1.84, .4, '#f4f1ea'], [-.3, 1.58, .58, '#c8362e']]) {
    v.box(x, y, z, .16, .14, .14, c, .03);
  }
  v.box(-.33, 1.36, .58, .08, .24, .04, '#f0a0b4', 0); // its ribbon
  v.box(0, 2.24, .2, .6, .26, .44, lace, .03); // the high lace collar
  v.box(0, 2.36, 0, 1.06, .1, .8, mauve, .02); // her shoulders
  // the head: black face, red lips, gold earrings, the black curls, the white lace cap with its mauve bow
  v.box(0, 2.46, 0, .78, .88, .72, BLACK_SKIN, .01);
  face(v, 2.46, .37, { brow: '#121010', lip: '#d8484a', nose: '#1d1716' });
  for (const s of [-1, 1]) v.box(s * .405, 2.62, .16, .05, .14, .06, '#d9a93a', 0);
  v.box(0, 2.68, -.4, .94, .84, .2, '#141212', .03);
  for (const s of [-1, 1]) for (const y of [2.84, 3.06]) v.box(s * .46, y, -.08, .18, .22, .6, '#141212', .03);
  v.box(0, 3.28, -.04, .92, .2, .84, '#141212', .03);
  v.box(0, 3.4, -.06, .84, .14, .76, lace, .02).box(0, 3.46, .2, .4, .16, .16, mauve, 0);
  const g = new THREE.Group();
  g.add(solid(v));
  return { g, hand: anchor(g, .34, 1.42, .8) };
}

// One of them alone in its lane, swaying as in the pair: k, a phase so two apart never sway together
const dancing = (build, k, width) => () => {
  const g = new THREE.Group(), { g: body, hand } = build();
  g.add(body);
  return { g, lanterns: [{ hand, width }], tick: t => { g.rotation.z = Math.sin(t * 3 + k) * .05; g.rotation.y = Math.sin(t * 1.5 + k) * .3; } };
};
export const ALONE = { gegant: dancing(porra, 0, .24), geganta: dancing(geganta, 1, .24), lladrefaves: dancing(lladrefaves, 2, .2), gegantona: dancing(gegantona, 3, .2) };
