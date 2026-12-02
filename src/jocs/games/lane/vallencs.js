// Valls's own people on the road (rules.js EGGS, owner 2 Dec 2026), each one of mulassa.cat's people (scene/representation) with
// what makes them them: the former mayor (named only so), Narcís Oller, Xat de Benaiges and Robert Gerhard. Each walks the road
// towards her; who has a free hand waves it. Sources and looks: propostes-logros/vallencs/LLISTA.md on the feat/lane-logros branch.
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { buildFigure } from '../../../scene/representation/models.js';
import { solid } from './solid.js';

// a figure's walk: a little bounce, and its right arm waving (or what `arm` does with it)
const walking = (p, arm = t => { p.arms[1].rotation.z = -2.4 + Math.sin(t * 5) * .35; }) => ({ g: p.g, tick: t => { arm(t); p.g.position.y = Math.abs(Math.sin(t * 4)) * .03; } });
// something carried in the left hand, upright before her: the forearm forward, the prop its own bone at the fist (as the vara)
function carry(p, build, lift = -1.5) {
  const a = p.arms[0], f = p.forearms[0], g = new THREE.Group(), v = new Vox();
  f.rotation.x = lift;
  g.position.copy(p.hand.c);
  g.quaternion.copy(a.quaternion).multiply(f.quaternion).invert();
  build(v);
  g.add(solid(v));
  f.add(g);
}
// boxes over the torso and head, in the torso's frame (the head's bottom at .6, scaled by headK)
const onTorso = (p, build) => { const v = new Vox(); build(v, p.spec.headK, p.spec.torsoD, .44 * p.spec.bw); p.torso.add(solid(v)); };

// Valls's former mayor (2008-2019): tall and broad, white hair swept back with volume, a short full white beard, a navy jacket
// with a pin on its lapel over an open white shirt
function exalcalde() {
  const p = buildFigure({ id: 'lane-exalcalde', meta: { gender: 'home' }, age: 'adult', build: 'ample', height: 1.06, skin: '#ecc0a0', beard: true,
    hair: { style: 'curt', colour: '#f1efea' }, top: { kind: 'jaqueta', colour: '#1f2a48', inner: '#fbfbf8' }, bottom: { kind: 'pantalons', colour: '#1f2a48' } });
  onTorso(p, (v, k, D) => {
    v.box(0, .6 + .38 * k, -.02 * k, .34 * k, .07 * k, .3 * k, '#f1efea', 0).box(0, .6 + .43 * k, -.08 * k, .28 * k, .05 * k, .2 * k, '#f1efea', 0); // the hair's volume
    v.box(.13, .47, D / 2 + .006, .035, .035, .012, '#c8102e', 0); // the pin on his lapel
  });
  return walking(p);
}

// Narcís Oller (1846-1930), the novelist: white hair and a trimmed white beard, a dark frock coat to the thighs over a waistcoat
// and a high white collar, La febre d'or under his arm
function oller() {
  const COAT = '#2b2622', p = buildFigure({ id: 'lane-oller', meta: { gender: 'home' }, age: 'gran', skin: '#efc6a6', beard: true,
    hair: { style: 'curt', colour: '#ecebe6' }, top: { kind: 'jaqueta', colour: COAT, inner: '#f6f4ee' }, bottom: { kind: 'pantalons', colour: '#3a3530' } });
  onTorso(p, (v, k, D, W) => {
    v.box(0, -.3, 0, W + .02, .3, D + .02, COAT); // the frock coat's skirt, down the thighs
    v.box(0, .2, D / 2 + .008, .07, .3, .012, '#6b5a48', 0); // the waistcoat between the fronts
    v.box(0, .58, D / 2 - .02, .16, .05, .06, '#ffffff', 0); // the high collar
  });
  carry(p, v => v.box(0, .02, .02, .05, .26, .2, '#7a2a24', .01).box(.028, .02, .02, .008, .24, .18, '#efe6d0', 0), -1.2); // the book, its pages
  return walking(p);
}

// Xat de Benaiges, the farmer who (the tradition says) first grilled the calçots: a red barretina flopped to one side, a blue
// smock, a red sash, trousers rolled up, a bunch of calçots in his hand
function xat() {
  const p = buildFigure({ id: 'lane-xat', meta: { gender: 'home' }, age: 'adult', skin: '#d9a27c', hair: { style: 'curt', colour: '#3a2a1e' },
    top: { kind: 'camisa', colour: '#4a78b8' }, bottom: { kind: 'curt', colour: '#6b5a44', legs: '#efe6d6' } });
  onTorso(p, (v, k, D, W) => {
    const RED = '#c0262d';
    v.box(0, .6 + .34 * k, 0, .37 * k, .1 * k, .35 * k, RED, 0).box(.06 * k, .6 + .44 * k, -.04 * k, .3 * k, .09 * k, .28 * k, RED, 0); // the barretina's band and body
    v.box(.2 * k, .6 + .46 * k, -.08 * k, .14 * k, .08 * k, .18 * k, RED, 0); // its top flopped over the side
    v.box(0, 0, 0, W + .03, .09, D + .03, RED, 0); // the sash
  });
  carry(p, v => {
    for (const [x, z] of [[-.03, 0], [.03, .02], [0, -.03], [.01, .03]]) v.box(x, -.04, z, .025, .14, .025, '#f2efe4', 0).box(x, .16, z, .02, .28, .02, '#4f8f3a', 0); // white bulbs, green stalks
    v.box(0, .02, 0, .1, .03, .1, '#b98a4a', 0); // the tie round them
  }, -1.1);
  return walking(p);
}

// Robert Gerhard (1896-1970), the composer, young: slim, dark hair combed back, a dark three-piece suit and tie; he walks
// conducting with a baton
function gerhard() {
  const p = buildFigure({ id: 'lane-gerhard', meta: { gender: 'home' }, age: 'adult', build: 'prim', skin: '#f0caa8', hair: { style: 'curt', colour: '#2a2420' },
    top: { kind: 'jaqueta', colour: '#2f3138', inner: '#f4f4f0' }, bottom: { kind: 'pantalons', colour: '#2f3138' } });
  onTorso(p, (v, k, D) => v.box(0, .3, D / 2 + .012, .04, .26, .012, '#6a1f2a', 0)); // the tie
  const f = p.forearms[1], baton = new Vox().box(0, -.2, 0, .015, .3, .015, '#f4f1e6', 0);
  const g = solid(baton);
  g.position.copy(p.hand.c);
  f.add(g);
  return walking(p, t => { p.arms[1].rotation.z = -1.6 + Math.sin(t * 6) * .35; p.arms[1].rotation.x = -.6; f.rotation.x = -.8 + Math.sin(t * 6 + 1) * .3; });
}

export const VALLENCS = { exalcalde, oller, xat, gerhard };
