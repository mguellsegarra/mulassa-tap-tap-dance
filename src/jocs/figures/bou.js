// The games' Bou tradicional de Valls: mulassa.cat's approved model (figures/bou/bou.js: its «Bonàs» head, its chain tail, its
// two carriers' legs under the skirt), whole on one frame a game moves, turns and scales, with the carriers' trot.
import * as THREE from 'three';
import { buildBou } from '../../figures/bou/bou.js';

const FEET = [[-.11, -.66], [.11, -.66], [-.11, .66], [.11, .66]]; // each carrier's feet under his own hips (bou-rig.js)
const STRIDE = .24, LIFT = .16; // m a foot goes ahead of and behind its place, and off the ground

export function bouRig() {
  const b = buildBou(), frame = new THREE.Group();
  frame.add(b.root, ...b.feet, ...b.legs, ...b.trunks, ...b.arms, b.limbs); // the legs live beside the shell, in its frame's metres
  // step: the trot's phase (rad, a footfall every π); go: 0 standing to 1 a whole stride; tuck: m its feet are drawn up (a jump).
  // The carriers step against each other, as a four-legged trot; the shell rides their steps, rocking a little
  function trot(step, go = 1, tuck = 0) {
    FEET.forEach(([x, z], i) => {
      const ph = step + ((i & 1) ^ (i >> 1) ? Math.PI : 0), up = Math.max(0, -Math.sin(ph)) * go; // on the ground going back, lifted coming forward
      b.feet[i].position.set(x, up * LIFT + tuck, z + Math.cos(ph) * STRIDE * go);
      b.feet[i].rotation.x = up * .5; // the heel up as it leaves the ground
    });
    b.root.position.y = Math.abs(Math.sin(step)) * .05 * go;
    b.body.rotation.set(Math.sin(step * 2) * .02 * go, 0, Math.sin(step) * .03 * go);
    b.poseLegs();
  }
  trot(0, 0);
  return { ...b, frame, trot };
}
