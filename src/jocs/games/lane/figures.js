// What comes along the road to Valls, each facing the Mulassa (+z): the Nans de la Ciutat (nans.js) and the Gegants (gegants.js),
// as a pair or each alone; and who runs away from the camera, turn by turn: the Mulassa herself, Pop's, and the Bou tradicional.
import * as THREE from 'three';
import { Vox, MAT } from '../../../scene/models/voxel.js';
import { gegants, ALONE } from './gegants.js';
import { solid } from './solid.js';
import { nan, NANS } from './nans.js';
import { buildFigure } from '../../../scene/representation/models.js';
import { BUMPS } from './bumps.js';
import { LANES } from './rules.js';
import { mulaRig, poseMula, MULA_POSES } from '../../figures/rigs.js';
import { bouRig } from '../../figures/bou.js';
import { store } from '#plassa/storage.js';

// An epic of a long run (epics.js): the Alcaldessa de Valls as Alchemy draws her (Dolors Batalla, the first, from
// 2003), one of mulassa.cat's own people (scene/representation): blonde, her hair up, a white suit, pearls at her ears, the
// gold-knobbed mayor's staff in her left hand, a lantern hanging from the same fist. She walks the road waving with her right.
function alcaldessa() {
  const p = buildFigure({ id: 'lane-alcaldessa', meta: { gender: 'dona' }, age: 'adult', skin: '#f1c9a5', hair: { style: 'monyo', colour: '#e8bd4a' },
    top: { kind: 'jaqueta', colour: '#f6f2ea', inner: '#ffffff' }, bottom: { kind: 'faldilla', colour: '#f6f2ea', legs: '#f1c9a5' } });
  // Lane poses her rigid meshes directly. Use the road's voxel material so her first
  // appearance doesn't link the crowd's skinned-normal shader during a run.
  p.g.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) o.material = MAT; });
  const k = p.spec.headK, pearls = new Vox();
  for (const s of [-1, 1]) pearls.box(s * .19 * k, .6 + .08 * k, .02, .07, .07, .07, '#fbf8f0', 0); // a pearl under each ear
  p.torso.add(solid(pearls));
  // the vara, carried upright: the elbow at her side, the forearm forward, and the rod its own bone through the fist (in the hand
  // box, as props.js hangs the cane at the palm), turned back against the arm's pose so it stands plumb
  const a = p.arms[0], f = p.forearms[0], vara = new THREE.Group(), v = new Vox(), WOOD = '#5b3420', GOLD = '#e2b64a', CORD = '#b98426';
  a.rotation.y = .3; // the upper arm turned out, so the pom stands clear of her ear
  f.rotation.x = -1.5;
  vara.position.copy(p.hand.c).x -= .045; // gripped at the fist's inner side (half width ~.055): the outer side holds the lantern
  vara.quaternion.copy(a.quaternion).multiply(f.quaternion).invert();
  v.box(0, -.38, 0, .05, .78, .05, WOOD, 0).box(0, -.43, 0, .07, .07, .07, GOLD, 0); // the rod and its ferrule
  v.box(0, .38, 0, .08, .05, .08, GOLD, 0).box(0, .59, 0, .06, .045, .06, GOLD, 0); // the collar under the pom, the button on it
  v.box(0, .43, 0, .11, .16, .11, GOLD, 0).box(0, .465, 0, .16, .09, .11, GOLD, 0).box(0, .465, 0, .11, .09, .16, GOLD, 0); // the pom: a ball of three boxes
  v.box(.045, .27, 0, .04, .11, .04, CORD, 0).box(.055, .21, 0, .06, .07, .06, CORD, 0); // the cord and its tassel
  vara.add(solid(v));
  f.add(vara);
  // her lantern's cord out of the same fist's outer side, its top at the fist's underside (the bent forearm's -z is down),
  // plumb: the lantern hangs just under the fist, clear of the rod
  const hand = new THREE.Object3D();
  hand.position.copy(p.hand.c).add(new THREE.Vector3(.065, 0, -.05));
  hand.quaternion.copy(vara.quaternion);
  f.add(hand);
  // the waving arm's pivot inside the jacket's shoulder, as the former mayor's below: its end buried through the whole wave,
  // which stops at 2.5 rad, the sleeve clear of her pearl
  p.arms[1].position.x += .125;
  p.arms[1].position.y -= .1;
  return { g: p.g, lanterns: [{ hand, width: .12 }], tick: t => { p.arms[1].rotation.z = -2.25 + Math.sin(t * 5) * .25; p.g.position.y = Math.abs(Math.sin(t * 4)) * .03; } };
}

// The second epic (owner, 2 Dec 2026): Valls's former mayor, named only so (locales figure.exalcalde). Tall and broad, white
// hair swept back with volume, a short full white beard, a navy jacket with a pin on its lapel over an open white shirt;
// he walks the road waving, as she does.
const HAIR_EX = '#d4d2cd'; // white going grey, a touch darker than pure white (owner, 2 Dec 2026)
function exalcalde() {
  const p = buildFigure({ id: 'lane-exalcalde', meta: { gender: 'home' }, age: 'adult', build: 'ample', height: 1.06, skin: '#ecc0a0', beard: true,
    hair: { style: 'curt', colour: HAIR_EX }, top: { kind: 'jaqueta', colour: '#1f2a48', inner: '#fbfbf8' }, bottom: { kind: 'pantalons', colour: '#1f2a48' } });
  const k = p.spec.headK, extra = new Vox();
  extra.box(0, .6 + .38 * k, -.02 * k, .34 * k, .07 * k, .3 * k, HAIR_EX, 0).box(0, .6 + .43 * k, -.08 * k, .28 * k, .05 * k, .2 * k, HAIR_EX, 0); // the hair's volume
  extra.box(.13, .47, p.spec.torsoD / 2 + .006, .035, .035, .012, '#c8102e', 0); // the pin on his lapel
  // his belly (owner, 2 Dec 2026: «més panxuda»): stepped boxes forward of the waist, the open shirt running over each,
  // a little wider than the chest, his resting arm hanging against it. [width, bottom y, height, reach past the jacket's front]
  const f = p.spec.torsoD / 2;
  for (const [w, y, h, out] of [[.56, .02, .38, .05], [.575, .06, .3, .1], [.59, .11, .2, .13], [.46, .09, .24, .17], [.3, .14, .14, .21]]) {
    extra.box(0, y, f + out / 2 - .05, w, h, out + .1, '#1f2a48', 0).box(0, y - .003, f + out / 2 - .044, .1, h + .006, out + .1, '#fbfbf8', 0);
  }
  p.torso.add(solid(extra));
  p.arms[0].rotation.z = .14; // his resting arm just clear of the belly's widest step (half .295 at 0.27 m under the shoulder)
  // the raised arm's pivot inside the jacket's shoulder: the shared pivot sits 7 cm outside the torso for a hanging arm, and
  // raised there the sleeve's end hung off the shoulder's corner. Its end is now buried through the whole wave, which
  // stops at 2.5 rad: further up, a sleeve from this pivot would cut into the beard
  p.arms[1].position.x += .13;
  p.arms[1].position.y -= .07;
  p.g.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) o.material = MAT; });
  return { g: p.g, tick: t => { p.arms[1].rotation.z = -2.25 + Math.sin(t * 5) * .25; p.g.position.y = Math.abs(Math.sin(t * 4)) * .03; } };
}

// sized to her, the game's measure (~2.3 m to her ears), each kind a clear step under or over her: the Gegants ~3.2 m, the
// Gegantons ~2.4 m, a Nan ~1.6 m (the Arlequí's hat over it); the giants' pair spans two lanes (rules.js LANES)
const GEGANTS = .64; // the Gegants' size
const sized = (build, k) => () => { const v = build(); v.g.scale.multiplyScalar(k); return v; };
// their names on the end sheet (main.js), as Memory's cards name them; one Armat, one Regidor. A name that is a post, not a
// person's, is translated: `figure.<kind>` in locales/ (the former mayor)
export const NAMES = { // i18n-ok: figure names, the same in every language
  alcalde: 'Alcalde', arlequi: 'Arlequí', armats: 'Armat', 'barret-verd': 'Barret Verd', catala: 'Català', // i18n-ok: figure names
  'dona-ullet': 'Dona de l’Ullet', jaia: 'Jaia', 'noia-maca': 'Noia Maca', regidors: 'Regidor', sabater: 'Sabater', // i18n-ok: figure names
  alcaldessa: 'L’Alcaldessa de Valls', gegants: 'Gegants', gegant: 'Gegant de la Porra', geganta: 'Geganta', lladrefaves: 'Lladrefaves', gegantona: 'Gegantona', // i18n-ok: figure names
};
export const BUILD = {
  ...Object.fromEntries(Object.keys(NANS).map(id => [id, sized(() => nan(id), .6)])), // a Nan: a man and his big head, under her ears
  alcaldessa, exalcalde,
  gegants: sized(() => gegants(LANES[2] / 2 / GEGANTS), GEGANTS), gegant: sized(ALONE.gegant, GEGANTS), geganta: sized(ALONE.geganta, GEGANTS),
  lladrefaves: sized(ALONE.lladrefaves, .62), gegantona: sized(ALONE.gegantona, .66), ...BUMPS, // the Gegantons, both the same height
};

const clamp = (v, m) => Math.max(-m, Math.min(m, v)), smooth = p => p * p * (3 - 2 * p);
export const LAND_S = .7; // a hit's flight: she lands this long after it (crash below)
// the stars that circle a runner's head while it is dizzy after a hit: three little yellow crosses, y m up (the run's metres)
function dizzyStars(y, z = 0) {
  const stars = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const v = new Vox().box(0, 0, 0, .3, .1, .1, '#ffd23f', 0).box(0, 0, 0, .1, .3, .1, '#ffd23f', 0).box(0, 0, 0, .1, .1, .3, '#ffd23f', 0);
    const s = v.mesh();
    s.castShadow = s.receiveShadow = false;
    s.position.set(Math.cos(i * 2.1) * .55, Math.sin(i * 3) * .08, Math.sin(i * 2.1) * .55);
    stars.add(s);
  }
  stars.position.set(0, y, z);
  stars.visible = false;
  return stars;
}
// the hit (t seconds since), a cartoon one, for whoever runs: squashed on the hit, knocked up and back (out of what was hit)
// in one whole twirl, never upside down; a squashed landing, then dizzy, with stars round the head. One whole turn: the
// runner ends facing the road again (CRASH_S in main.js, the «boing» in sound.js at LAND_S). Places `spin` and the stars
// → up: 0-1-0 the flight's height; sq: how squashed; dizzy: the wobble after landing (rad)
function knock(t, spin, stars) {
  const fly = smooth(Math.min(1, Math.max(0, (t - .1) / (LAND_S - .1)))), up = Math.sin(fly * Math.PI);
  const after = Math.max(0, t - LAND_S), land = Math.max(0, 1 - after / .25), fade = Math.max(0, 1 - after / .5);
  const dizzy = Math.sin(after * 14) * .22 * fade;
  spin.position.set(0, 1.3 * up, 1.4 * fly);
  spin.rotation.set(.3 * up, 2 * Math.PI * fly, dizzy); // nose up in the air, turning round
  stars.visible = t > LAND_S - .08;
  stars.rotation.y = t * 7;
  stars.scale.setScalar(Math.min(1, (t - LAND_S + .08) / .15));
  return { up, dizzy, sq: (t < .1 ? Math.sin(t / .1 * Math.PI) * .5 : 0) + (after > 0 ? Math.sin(land * Math.PI) * .4 : 0) };
}
// The Mulassa, from behind: Pop's, trotting, her head up. A lane change is a little show: she hops, leans into it, whips
// her head towards the new lane with her mouth open and throws her ears and tail the other way.
export function createMulassa() {
  const m = mulaRig(), pose = { ...MULA_POSES[0], yaw: 0, turn: 0 };
  const g = new THREE.Group(), spin = new THREE.Group(), stars = dizzyStars(2); // over her head
  m.root.rotation.y = Math.PI;
  m.root.scale.setScalar(.5);
  spin.add(m.root, stars);
  g.add(spin);
  let hop = 1, side = 0; // the hop's progress 0 → 1, and which way she went
  let gait = 0, trot = 0; // the pose's and the trot's phases, added frame by frame: time × speed would race as the speed changes
  return {
    g, voice: 'mula', // her sounds (sound.js VOICES)
    switched(dir) { if (!dir && hop < .5) return; hop = 0; side = dir; }, // a bump (dir 0) on the way up rides the hop she is in
    // c: how far she still is from her lane (m, signed)
    tick(t, dt, speed, c) {
      const k = speed / 14;
      gait += dt * k;
      trot += dt * 9 * Math.sqrt(k);
      const step = trot;
      hop = Math.min(1, hop + dt / .3);
      const air = Math.sin(hop * Math.PI), show = air * side;
      poseMula(m, pose, gait);
      spin.rotation.set(0, 0, 0);
      spin.position.set(0, 0, 0);
      stars.visible = false;
      m.root.position.y = Math.abs(Math.sin(step)) * .12 + air * .55; // the carriers' trot, and the hop
      m.root.scale.set(.5 * (1 - air * .1), .5 * (1 + air * .18), .5); // stretched in the air
      m.root.rotation.set(-air * .18, Math.PI + clamp(-.2 * c, .45), clamp(-.16 * c, .4)); // nose up, turned and leaning into the lane
      m.head.rotation.y += -show * .9; // she looks where she goes
      m.head.rotation.z = show * .35;
      m.jaw.rotation.x = Math.max(m.jaw.rotation.x, air * .9); // and says so
      m.ears.forEach((e, i) => { e.rotation.z = (i ? 1 : -1) * .35 + show * .8; });
      m.tail.rotation.x = air * 1.2;
      return Math.sin(step); // the trot's phase, for the hooves' sound
    },
    // the hit (knock above): her mouth open, her ears and tail thrown up, her head wobbling as she comes round
    crash(t) {
      const { up, dizzy, sq } = knock(t, spin, stars);
      m.root.position.y = 0;
      m.root.rotation.set(0, Math.PI, 0);
      m.root.scale.set(.5 * (1 + .3 * sq), .5 * (1 - .35 * sq), .5 * (1 + .3 * sq));
      m.jaw.rotation.x = .9;
      m.head.rotation.z = dizzy * 1.6;
      m.ears.forEach((e, i) => { e.rotation.z = (i ? 1 : -1) * (.35 + .8 * up) + dizzy * 2; });
      m.tail.rotation.x = 1.2 * up;
    },
  };
}

const BOU_K = .58; // its size beside her: as long, a little wider (a bou is), its back and its horns under her ears
// The Bou tradicional de Valls, mulassa.cat's own, from behind: its two carriers trot under the skirt. A lane change: it hops
// with its feet drawn up, leans into it, looks where it goes and bellows with its tongue out (its BRAMA); the chain tail
// follows by its own weight (figures/bou/bou-tail.js).
export function createBou() {
  const b = bouRig(), g = new THREE.Group(), spin = new THREE.Group(), stars = dizzyStars(1.8, -.9); // over its head, ahead of its back
  b.frame.rotation.order = 'YXZ';
  spin.add(b.frame, stars);
  g.add(spin);
  let hop = 1, side = 0, trot = 0, wag = 0, was = 0; // was: the crash's last t (the tail wants each frame's dt)
  // its head's own gags and the BRAMA (sq 0-1, bou-heads.js play), where it looks (rad), and its tail
  function live(t, dt, sq, look) {
    b.cap.play(t, t * 1.6, sq);
    b.cap.neck.rotation.y = look;
    b.swingTail(dt);
  }
  return {
    g, voice: 'bou', // its sounds (sound.js VOICES)
    switched(dir) { if (!dir && hop < .5) return; hop = 0; side = dir; }, // as hers: a bump on the way up rides the hop it is in
    tick(t, dt, speed, c) {
      const k = speed / 14;
      trot += dt * 9 * Math.sqrt(k);
      hop = Math.min(1, hop + dt / .3);
      const air = Math.sin(hop * Math.PI);
      was = 0;
      spin.rotation.set(0, 0, 0);
      spin.position.set(0, 0, 0);
      stars.visible = false;
      b.trot(trot, Math.min(1, k), air * .3); // standing on the home
      b.frame.position.y = air * .55; // the hop
      b.frame.scale.set(BOU_K * (1 - air * .1), BOU_K * (1 + air * .18), BOU_K); // stretched in the air
      b.frame.rotation.set(-air * .18, Math.PI + clamp(-.2 * c, .45), clamp(-.16 * c, .4)); // nose up, turned and leaning into the lane
      wag += dt * k; // her tail's own clock (rigs.js poseMula: sin(10·gait)): it quickens with the speed as hers does (owner)
      b.swingTail.beat(wag * 10 / Math.PI); // a flick each way per wag of hers (owner: it hung still); its weight does the rest
      b.tail.rotation.z = Math.sin(wag * 10) * .45; // and its root swings as hers: the chain alone lagged behind a fast wag
      live(t, dt, air, -air * side * .6);
      return Math.sin(trot); // the trot's phase, for the carriers' steps
    },
    // the hit (knock above): its feet drawn up in the air, bellowing all the way, its head wobbling as it comes round
    crash(t) {
      const { up, dizzy, sq } = knock(t, spin, stars), dt = t - was;
      was = t;
      b.trot(trot, 0, .25 * up);
      b.tail.rotation.z = 0; // the hit: its tail falls by its weight
      b.frame.position.y = 0;
      b.frame.rotation.set(0, Math.PI, 0);
      b.frame.scale.set(BOU_K * (1 + .3 * sq), BOU_K * (1 - .35 * sq), BOU_K * (1 + .3 * sq));
      live(t, dt, 1, 0);
      b.cap.head.rotation.z = dizzy * 1.6;
    },
  };
}

const TURN = 'jocs.lane.turn'; // whose turn it is on this device: '1' the Bou's
// Who runs: the Mulassa and the Bou take turns, run by run (owner, 1 Dec 2026). One runner's interface for main.js, which
// says when a run is over (turn()). Both are shown until the first turn(0): the renderer compiles the Bou's own program at
// boot, not in its first run.
export function createRunners() {
  const all = [createMulassa(), createBou()], g = new THREE.Group();
  let i = store.get(TURN) === '1' ? 1 : 0;
  g.add(...all.map(r => r.g));
  return {
    g,
    get voice() { return all[i].voice; },
    turn(by = 1) {
      i = (i + by) % all.length;
      store.set(TURN, i);
      all.forEach((r, k) => { r.g.visible = k === i; });
    },
    persistNext() { store.set(TURN, (i + 1) % all.length); },
    switched: dir => all[i].switched(dir), tick: (...a) => all[i].tick(...a), crash: t => all[i].crash(t),
  };
}
