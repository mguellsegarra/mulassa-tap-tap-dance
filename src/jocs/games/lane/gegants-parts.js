// What Valls's four giants share (gegants.js, gegantons.js): their metals and lace, a face, the hand a lantern hangs from.
import * as THREE from 'three';

export const GOLD = '#d9a93a', SILVER = '#c9ccd2', LACE = '#f4f1ea', CRIMSON = '#c8282e';
const EYE = '#2a1a12';
// where a lantern hangs (lanterns.js): a point at a fist's underside, in the figure's own frame
export function anchor(g, x, y, z) {
  const hand = new THREE.Object3D();
  hand.position.set(x, y, z);
  g.add(hand);
  return hand;
}

// a face's front details on a head whose front is at z = f
export function face(v, y, f, { brow, lip, nose }) {
  for (const s of [-1, 1]) {
    v.box(s * .17, y + .5, f, .16, .08, .04, '#f6f1ea', 0).box(s * .17, y + .51, f + .01, .08, .06, .04, EYE, 0); // eye, the pupil inside the white's rim
    v.box(s * .17, y + .62, f, .2, .05, .04, brow, 0);
  }
  v.box(0, y + .3, f, .12, .2, .08, nose, 0);
  v.box(0, y + .2, f, .2, .05, .04, lip, 0);
}
