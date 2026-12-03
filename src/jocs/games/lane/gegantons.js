// The Gegantons de la Ciutat, smaller and big-headed, in the dress they wear since June 2023 (Josep Maria Casas, El Barato, Reus).
// The Lladrefaves (Robafaves): a black face with red lips, a white wig tied behind with a black bow, a black tricorn edged in
// white feathers with a gold badge, a big white lace jabot, a long black velvet coat braided and buttoned in gold over a silver
// brocade waistcoat, lace at his wrists, black hands holding a coiled black whip, black breeches and white stockings.
// The Gegantona: a black face with red lips and gold hoops, black curls under a dark hat with a gold band, a feather and a long
// white ribbon behind, a coral bodice with its flared skirts, a purple-edged neckline over a high white collar, white puffed
// sleeves, a round fan in her left hand, a sage green overskirt with tucks and a gold line over a darker green skirt.
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { solid } from './solid.js';
import { GOLD, LACE, anchor, face } from './gegants-parts.js';

const BLACK_SKIN = '#2a2220';
// the carrier's window: a dark hole behind a lattice of the cloth's own colour, on a front at z = f
function grille(v, x, y, f, cloth) {
  v.box(x, y - .01, f, .28, .28, .04, '#2c1a16', 0);
  for (const k of [-.06, .06]) v.box(x + k, y, f, .04, .26, .06, cloth, 0).box(x, y + .11 + k, f, .26, .04, .06, cloth, 0);
}
export function lladrefaves() {
  const v = new Vox(), coat = '#1d1c24', silk = '#cfd5e2', motif = '#8d9bc4', ink = '#121114';
  // black shoes, white-soled, white stockings, black breeches to the knee
  for (const s of [-1, 1]) {
    v.box(s * .2, 0, .1, .3, .08, .44, '#e9e5dd', 0).box(s * .2, .08, .08, .28, .14, .4, '#1a1a1a', 0);
    v.box(s * .2, .22, 0, .26, .44, .3, LACE, 0).box(s * .2, .66, 0, .3, .46, .34, '#1d1b1e', 0);
  }
  // the black velvet coat, its skirts down past his knees at the sides and behind, a gold line round their foot
  v.box(0, 1.0, -.04, 1.04, 1.5, .78, coat, .02).box(0, .5, -.35, 1.1, .5, .22, coat, .02).box(0, .5, -.35, 1.12, .06, .24, GOLD, 0);
  for (const s of [-1, 1]) v.box(s * .42, .5, -.04, .26, .5, .8, coat, .02).box(s * .42, .5, -.04, .28, .06, .82, GOLD, 0);
  // open on the silver brocade waistcoat, cut in two points, its gold buttons
  v.box(0, 1.0, .33, .46, 1.2, .1, silk, .02);
  for (const s of [-1, 1]) {
    v.box(s * .13, .82, .33, .2, .18, .1, silk, .02);
    for (const [y, x] of [[.9, .13], [1.14, .15], [1.38, .13], [1.6, .15]]) v.box(s * x, y, .38, .08, .08, .02, motif, 0);
  }
  for (const y of [1.06, 1.3, 1.54]) v.box(0, y, .38, .06, .06, .04, GOLD, 0);
  // the gold braid down the coat's edges and its buttons; the sleeves, their wide cuffs braided in gold, lace at the wrist
  for (const s of [-1, 1]) {
    v.box(s * .27, .52, .36, .08, 1.9, .06, GOLD, 0);
    for (const y of [.86, 1.16, 1.86]) v.box(s * .42, y, .36, .07, .07, .04, GOLD, 0);
    v.box(s * .66, 1.5, .04, .3, .96, .36, coat, .02).box(s * .46, 1.44, .3, .3, .3, .4, coat, .02); // the forearm forward
    v.box(s * .46, 1.42, .46, .34, .34, .06, GOLD, 0).box(s * .46, 1.42, .54, .34, .34, .08, LACE, .03);
    v.box(s * .46, 1.48, .66, .22, .22, .22, BLACK_SKIN, 0); // his hands: the lantern's is his right
  }
  // the whip in his left hand: its handle up, its lash coiled under the fist
  v.box(.46, 1.4, .68, .06, .5, .06, ink, 0).box(.3, .92, .68, .05, .5, .05, ink, 0).box(.62, .92, .68, .05, .5, .05, ink, 0);
  v.box(.46, .92, .68, .37, .05, .05, ink, 0).box(.46, 1.4, .68, .37, .05, .05, ink, 0);
  // the big white lace jabot, frilled down his chest in steps
  v.box(0, 2.2, .44, .66, .26, .14, LACE, 0).box(0, 1.96, .43, .52, .26, .12, LACE, 0).box(0, 1.76, .42, .36, .22, .1, LACE, 0);
  v.box(0, 2.46, 0, 1.12, .12, .8, coat, .02); // his shoulders
  // the head: black face, red lips, the wig's white curls at the sides, tied behind with a black bow
  v.box(0, 2.58, 0, .8, .9, .74, BLACK_SKIN, .01);
  face(v, 2.58, .38, { brow: '#121010', lip: '#d8484a', nose: '#1d1716' });
  for (const s of [-1, 1]) for (const y of [2.66, 2.92]) v.box(s * .45, y, -.04, .16, .24, .5, LACE, .02);
  v.box(0, 2.66, -.4, .76, .7, .1, LACE, 0).box(0, 2.62, -.47, .36, .14, .06, ink, 0).box(0, 2.34, -.45, .16, .3, .08, LACE, 0);
  // the black tricorn, its brim turned up all round and edged in white feathers over a gold line, a gold badge in front
  v.box(0, 3.48, 0, 1.3, .1, 1.1, ink, 0).box(0, 3.58, 0, .86, .3, .76, ink, .02);
  for (const s of [-1, 1]) v.box(s * .62, 3.58, -.06, .1, .2, .9, ink, 0).box(s * .62, 3.78, -.06, .14, .1, .94, LACE, .03).box(s * .68, 3.72, -.06, .02, .05, .9, GOLD, 0);
  v.box(0, 3.58, .52, .9, .2, .08, ink, 0).box(0, 3.78, .52, .94, .1, .12, LACE, .03).box(0, 3.72, .56, .88, .05, .02, GOLD, 0);
  v.box(0, 3.59, .56, .18, .16, .04, GOLD, 0).box(0, 3.64, .56, .08, .06, .06, '#a87c1e', 0);
  const g = new THREE.Group();
  g.add(solid(v));
  return { g, hand: anchor(g, -.46, 1.48, .78) };
}

export function gegantona() {
  const v = new Vox(), coral = '#d2453a', purple = '#6a3f8f', sage = '#9db183', tuck = '#88a070', deep = '#1f5a45', curls = '#141212', hat = '#1c3a30';
  // the darker green skirt under the sage overskirt, flaring in steps, its tucks and its gold line
  v.box(0, 0, 0, 1.56, .28, 1.34, deep, .02).box(0, .26, 0, 1.5, .44, 1.28, sage, .02).box(0, .7, 0, 1.36, .5, 1.16, sage, .02);
  for (const y of [.32, .42]) v.box(0, y, 0, 1.52, .03, 1.3, tuck, 0);
  v.box(0, .54, 0, 1.52, .04, 1.3, GOLD, 0);
  // the coral bodice: its skirts flared over her hips, longer at the sides, edged in purple; the carrier's window in its front
  v.box(0, 1.1, 0, 1.42, .32, 1.2, coral, .02).box(0, 1.4, 0, .98, .96, .8, coral, .02).box(0, .98, .56, .44, .14, .1, coral, .02);
  for (const s of [-1, 1]) v.box(s * .58, .88, 0, .3, .24, 1.04, coral, .02).box(s * .58, .86, 0, .32, .04, 1.06, purple, 0);
  grille(v, 0, 1.48, .4, coral);
  // the square neckline edged in purple over the white front, up to the high lace collar and its gold brooch
  v.box(0, 2.18, .4, .52, .17, .02, LACE, 0).box(0, 2.04, .4, .36, .14, .02, LACE, 0).box(0, 2.0, .4, .44, .04, .04, purple, 0);
  for (const s of [-1, 1]) v.box(s * .2, 2.04, .4, .04, .14, .04, purple, 0).box(s * .25, 2.16, .4, .1, .04, .04, purple, 0).box(s * .28, 2.2, .4, .04, .15, .04, purple, 0);
  v.box(0, 2.3, .06, .5, .2, .52, LACE, .03).box(0, 2.36, .32, .07, .07, .03, GOLD, 0);
  v.box(0, 2.36, 0, 1.06, .1, .8, coral, .02); // her shoulders
  // coral sleeves to the elbow, then white and puffed; her right hand forward for the lantern, her left up with the fan
  for (const s of [-1, 1]) v.box(s * .62, 1.7, .04, .3, .65, .38, coral, .02);
  v.box(-.52, 1.38, .4, .36, .32, .44, LACE, .03).box(-.34, 1.42, .68, .22, .22, .22, BLACK_SKIN, 0);
  v.box(.66, 1.4, .22, .36, .32, .42, LACE, .03).box(.74, 1.49, .5, .22, .22, .22, BLACK_SKIN, 0);
  // the round fan on its handle, edged in purple
  v.box(.74, 1.7, .52, .06, .16, .06, curls, 0).box(.74, 1.8, .5, .34, .52, .05, purple, 0).box(.74, 1.89, .5, .52, .34, .05, purple, 0);
  v.box(.74, 1.84, .53, .28, .44, .05, '#a9b59a', 0).box(.74, 1.92, .53, .44, .28, .05, '#a9b59a', 0);
  // the head: black face, red lips, gold hoops, the black curls
  v.box(0, 2.46, 0, .78, .88, .72, BLACK_SKIN, .01);
  face(v, 2.46, .37, { brow: '#121010', lip: '#d8484a', nose: '#1d1716' });
  for (const s of [-1, 1]) v.box(s * .405, 2.56, .16, .05, .2, .08, GOLD, 0);
  v.box(0, 2.68, -.4, .94, .7, .2, curls, .03);
  for (const s of [-1, 1]) for (const y of [2.84, 3.06]) v.box(s * .46, y, -.08, .18, .22, .6, curls, .03);
  v.box(0, 3.26, -.04, .92, .12, .84, curls, .03);
  // the dark hat: its roll, a gold band, the crown, a red flower and a feather at her left; the long white ribbon down her right
  v.box(0, 3.36, -.02, .98, .1, .9, hat, .02).box(0, 3.46, -.02, .94, .05, .84, GOLD, 0).box(0, 3.51, -.02, .9, .14, .8, hat, .02);
  v.box(.44, 3.48, .2, .14, .14, .14, '#d8552a', 0).box(.44, 3.6, .1, .06, .2, .14, '#2f6a50', 0);
  v.box(-.56, 2.86, -.33, .2, .56, .08, LACE, 0).box(-.68, 2.36, -.33, .26, .56, .08, LACE, 0);
  v.box(-.82, 1.9, -.33, .3, .52, .08, LACE, 0).box(-.94, 1.5, -.33, .32, .46, .08, LACE, 0);
  const g = new THREE.Group();
  g.add(solid(v));
  return { g, hand: anchor(g, -.34, 1.42, .8) };
}
