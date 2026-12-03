// The Nans de la Ciutat de Valls (UAF; docs/jocs/memory-sources.md, Memory's cards), coming down the road: a big papier-mâché
// head on a person's body, chunky voxels facing the Mulassa (+z), each told apart from afar by its hat, hair and dress.
// One builder, ten looks (NANS). The names to the faces follow Memory's, some still unverified there.
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { solid } from './solid.js';

const SKIN = '#e9b48a', NOSE = '#d4936a', EYE = '#24160f', WHITE = '#f6f2ea', MOUTH = '#8c2a26', CHEEK = '#e88a7a', SHOE = '#1e1a1a';
const HY = 1.5, HW = 1.0, HD = .9, HH = 1.05, F = HD / 2; // the head: where it starts, its size; F: its front

// the face: eyes (one winking), brows, a big nose, a wide smile, cheeks; glasses and moustache when it has them. Each layer its own
// front plane (F + depth / 2): two overlapping faces on one plane flicker as the head turns
function face(v, n) {
  for (const s of [-1, 1]) {
    const y = HY + .58;
    if (n.wink && s > 0) v.box(s * .22, y + .05, F, .2, .05, .04, EYE, 0);
    else v.box(s * .22, y, F, .2, .18, .04, WHITE, 0).box(s * .2, y + .02, F, .1, .12, .08, EYE, 0); // the pupil a plane in front
    v.box(s * .22, y + .24, F, .24, .06, .04, n.brow ?? n.hair, 0);
    v.box(s * .34, HY + .3, F, .14, .1, .03, CHEEK, 0);
    if (n.glasses) v.box(s * .22, y - .04, F, .28, .03, .12, '#1a1a1a', 0).box(s * .22, y + .17, F, .28, .03, .12, '#1a1a1a', 0) // the rims
      .box(s * .36, y - .01, F, .03, .18, .12, '#1a1a1a', 0).box(s * .08, y - .01, F, .03, .18, .12, '#1a1a1a', 0);
  }
  v.box(0, HY + .32, F, n.nose ?? .2, .26, .14, NOSE, 0); // the nose sticks out, a shade darker than the face
  v.box(0, HY + .16, F, .38, .08, .04, MOUTH, 0); // the smile, its corners up (beside it, not over it)
  for (const s of [-1, 1]) v.box(s * .22, HY + .2, F, .06, .08, .04, MOUTH, 0);
  if (n.moustache) v.box(0, HY + .26, F, .42, .1, .1, n.moustache, 0);
}

// the hair: the back and sides always; the top unless the style is bald on top
function hair(v, n) {
  const c = n.hair, top = HY + HH;
  if (n.style !== 'bald' && !n.hat) v.box(0, top, 0, HW + .04, .14, HD + .04, c, 0); // under a hat, the hat is the top
  v.box(0, HY + .3, -F - .04, HW + .04, HH - .2, .1, c, 0);
  for (const s of [-1, 1]) v.box(s * (HW / 2 + .03), HY + .4, -.1, .08, HH - .3, HD * .7, c, 0);
  if (n.style === 'curls') for (const s of [-1, 1]) for (const y of [HY + .3, HY + .55]) v.box(s * (HW / 2 + .08), y, .05, .14, .2, .3, c, .03);
  if (n.style === 'bun') v.box(0, top - .1, -F - .14, .4, .36, .2, c, .03); // the Jaia's, gathered at the back, a parting on top
  if (n.style === 'bun') v.box(0, top + .14, .1, .04, .02, .6, '#7a7a7a', 0);
  if (n.style === 'bob') for (const s of [-1, 1]) v.box(s * (HW / 2 + .1), HY + .55, 0, .2, .5, .5, c, .04); // puffed at the sides
  if (n.style === 'wavy') for (const s of [-1, 1]) v.box(s * (HW / 2 + .06), HY + .1, -.05, .14, .9, .6, c, .04); // down past the ears
}

// the hats: the Arlequí's three-pointed bell cap, the Armat's helmet, the green trilby, the Regidor's tricorn
function hat(v, n) {
  const top = HY + HH;
  if (n.hat === 'jester') {
    v.box(0, top - .06, 0, HW + .08, .2, HD + .08, '#f2c230', 0);
    for (const [x, z, c] of [[-.38, 0, '#d8342f'], [0, -.1, '#2f9a4a'], [.38, 0, '#d8342f']]) {
      v.box(x, top + .12, z, .3, .5, .3, c, .03).box(x * 1.5, top + .5, z, .2, .2, .2, c, .03).box(x * 1.9, top + .46, z + .05, .14, .14, .14, '#f2c230', .05); // a bell
    }
  } else if (n.hat === 'helmet') {
    v.box(0, top - .4, 0, HW + .1, .6, HD + .1, '#b9bec6', .03).box(0, top + .2, 0, .2, .14, HD, '#9aa0a8', 0); // dome and crest
    v.box(0, HY + .74, F + .04, HW + .14, .12, .06, '#9aa0a8', 0); // the visor's edge over the eyes, past the dome's sides
    for (const s of [-1, 1]) v.box(s * (HW / 2 + .05), HY + .2, 0, .06, .6, HD * .8, '#b9bec6', 0);
  } else if (n.hat === 'trilby') {
    v.box(0, top - .02, .04, HW + .5, .06, HD + .45, '#2f7a3a', 0).box(0, top + .04, 0, HW * .8, .36, HD * .75, '#2f7a3a', .03);
    v.box(0, top + .06, 0, HW * .82, .1, HD * .77, '#f2c230', 0); // its band
  } else if (n.hat === 'tricorn') {
    v.box(0, top - .02, 0, HW + .5, .1, HD + .3, '#5a3a22', 0).box(0, top + .08, 0, HW * .8, .3, HD * .7, '#5a3a22', .03);
    for (const s of [-1, 1]) v.box(s * (HW / 2 + .22), top + .02, -.1, .12, .3, .7, '#c9a24a', 0); // the gold-edged sides turned up
    v.box(0, top + .02, -F - .12, HW + .3, .3, .1, '#5a3a22', 0);
  }
}

// the body: legs (or a long dress), the clothes, the arms and what the hands hold
function body(v, n) {
  const { coat, shirt = WHITE, legs = '#2c2a30' } = n;
  if (n.dress) v.box(0, .12, 0, .78, .9, .56, n.dress, .02);
  else for (const s of [-1, 1]) v.box(s * .17, .12, 0, .26, .74, .3, legs, 0);
  for (const s of [-1, 1]) v.box(s * .17, 0, .04, .28, .12, .38, SHOE, 0);
  v.box(0, .82, 0, .82, .72, .52, coat, .02); // the torso
  if (n.checks) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) v.box(-.3 + i * .2, .84 + j * .2, .265, .2, .2, .01, n.checks, 0);
  if (n.open) v.box(0, .84, .265, .24, .68, .02, shirt, 0); // an open coat over the shirt
  if (n.tie) v.box(0, .96, .28, .1, .52, .02, n.tie, 0);
  if (n.apron) v.box(0, .5, .27, .6, .92, .02, n.apron, 0);
  if (n.vest) for (const s of [-1, 1]) v.box(s * .25, .9, .27, .24, .6, .04, n.vest, 0); // in front of a dress's front too (.28)
  if (n.sash) v.box(0, 1.1, .27, .84, .12, .02, n.sash, 0);
  if (n.shawl) {
    v.box(0, 1.2, 0, .9, .33, .58, n.shawl, .02);
    for (let i = 0; i < 6; i++) v.box(-.3 + i * .12, 1.06, .29, .05, .16, .01, n.shawl, 0); // its fringe
  }
  if (n.flowers) for (const [x, y] of [[-.25, .3], [.2, .55], [-.1, .8], [.28, .2]]) v.box(x, y, .282, .12, .12, .016, n.flowers, 0);
  if (n.dots) for (const [x, y] of [[-.2, 1.2], [.2, 1.2], [-.1, 1.05], [.1, 1.05]]) v.box(x, y, .27, .06, .06, .01, '#e6e1d8', 0);
  if (n.cape) v.box(0, .4, -.32, .9, 1.1, .08, n.cape, .02);
  v.box(.5, .9, 0, .2, .62, .26, n.sleeve ?? coat, .02).box(.5, .76, .02, .18, .16, .18, n.skin ?? SKIN, 0); // the right arm hangs (the left: lanternArm)
  // the collar under the big head
  if (n.collar === 'jabot') v.box(0, 1.1, .28, .3, .42, .08, WHITE, .02).box(0, 1.3, .32, .24, .2, .06, WHITE, .02);
  if (n.collar === 'round') v.box(0, 1.4, .1, .78, .12, .5, WHITE, .03);
  if (n.collar === 'ruff') { // side by side, every other one standing out
    for (let i = 0; i < 6; i++) v.box(-.4 + i * .16, 1.44, .14, .16, .14, .48 + (i % 2) * .04, ['#d8342f', '#f2c230', '#2f9a4a'][i % 3], 0);
  }
  if (n.collar === 'bow') v.box(0, 1.36, .28, .3, .1, .04, '#1a1a1a', 0).box(0, 1.2, .28, .06, .16, .02, '#1a1a1a', 0); // the loop over the ends
  if (n.prop) v.box(.62, 0, .14, .07, 1.3, .07, n.prop, 0).box(.62, 1.28, .14, .12, .1, .12, n.propTop ?? n.prop, 0); // a cane or a staff
}

export const NANS = {
  alcalde: { hair: '#2a2420', style: 'bald', coat: '#1d1d22', collar: 'jabot', prop: '#2a2a2a', propTop: '#d9a93a' },
  arlequi: { hair: '#c8642f', hat: 'jester', coat: '#cfe0f0', checks: '#6f9fd6', collar: 'ruff', legs: '#6f9fd6' },
  armats: { hair: '#4a3020', hat: 'helmet', coat: '#f2eee6', cape: '#c0283c', sash: '#d9a93a', legs: '#f2eee6' },
  'barret-verd': { hair: '#3a2618', hat: 'trilby', coat: '#7a4a2b', open: true, tie: '#c0283c' },
  catala: { hair: '#3a2c22', style: 'bald', coat: '#f2eee6', vest: '#6e7076', nose: .28, brow: '#2a2018', legs: '#5a5c62' },
  'dona-ullet': { hair: '#22201e', style: 'bob', coat: '#7d93bd', dress: '#7d93bd', collar: 'round', wink: true },
  jaia: { hair: '#9a9a98', style: 'bun', coat: '#8c8c8e', dress: '#8c8c8e', dots: true, collar: 'bow', vest: '#2a2a2c' },
  'noia-maca': { hair: '#7a4a2a', style: 'wavy', coat: '#4aa64a', dress: '#4aa64a', flowers: '#f6f2ea', shawl: '#f07a28' },
  regidors: { hair: '#c9c9c9', style: 'curls', hat: 'tricorn', coat: '#1d1d22', dress: '#1d1d22', sleeve: '#1d1d22', prop: '#1a1a1a' },
  sabater: { hair: '#2a2420', coat: '#f2eee6', apron: '#6a3f24', glasses: true, moustache: '#16110f', brow: '#16110f' },
};

// the left arm, turning at the shoulder and the elbow. By day it hangs as the right one does; as the lanterns come on (lit 0 → 1)
// the elbow bends and the fist comes forward, clear of the body, for the lantern (lanterns.js) to hang from the anchor in it:
// from the fist's end while it hangs, from under it while it carries, never out of it in between
const SHOULDER = [-.5, 1.5];
function lanternArm(n) {
  const upper = new Vox(), lower = new Vox(), arm = new THREE.Group(), forearm = new THREE.Group(), hand = new THREE.Object3D();
  const hang = 1.45, carryAt = new THREE.Vector3(0, -.11, .58), hangAt = new THREE.Vector3(0, -.02, .64); // hang: the forearm's turn down (rad), a little short of plumb
  upper.box(0, -.34, 0, .2, .34, .26, n.sleeve ?? n.coat, .02);
  lower.box(0, -.1, .23, .2, .2, .5, n.sleeve ?? n.coat, .02); // forward from the elbow, as it carries
  lower.box(0, -.11, .56, .18, .18, .16, n.skin ?? SKIN, 0); // the fist, ahead of a vest's front as the lantern swings
  forearm.position.y = -.26; // the elbow
  forearm.add(solid(lower), hand);
  arm.position.set(SHOULDER[0], SHOULDER[1], 0);
  arm.add(solid(upper), forearm);
  return {
    arm,
    hand,
    pose(t, lit) {
      const k = lit * lit * (3 - 2 * lit);
      arm.rotation.x = Math.sin(t * 6) * .06; // a little swing with the steps (one a step each way), the lantern following it
      forearm.rotation.x = hang * (1 - k);
      hand.position.lerpVectors(hangAt, carryAt, k);
    },
  };
}

// one Nan, bouncing on its feet and swaying its big head as the Nans do in the cercavila
export function nan(id) {
  const n = NANS[id], v = new Vox(), headV = new Vox();
  body(v, n);
  headV.box(0, HY, 0, HW, HH, HD, n.skin ?? SKIN, .02);
  for (const s of [-1, 1]) headV.box(s * (HW / 2 + .025), HY + .22, 0, .05, .2, .14, n.skin ?? SKIN, 0); // the ears, under the hair
  face(headV, n);
  hair(headV, n);
  hat(headV, n);
  const g = new THREE.Group(), head = new THREE.Group();
  const h = solid(headV);
  h.position.y = -HY; // the head turns about its neck
  head.position.y = HY;
  head.add(h);
  const left = lanternArm(n);
  g.add(solid(v), head, left.arm);
  left.pose(0, 0);
  return {
    g, lanterns: [{ hand: left.hand, width: .17 }],
    // lit: the lanterns' strength (road.js), which raises the arm
    tick: (t, lit = 0) => { g.position.y = Math.abs(Math.sin(t * 6)) * .12; head.rotation.z = Math.sin(t * 3) * .12; head.rotation.y = Math.sin(t * 1.7) * .25; left.pose(t, lit); },
  };
}
