// The campanar of Sant Joan, Valls (some 74 m), in metres, from photographs: a tall square shaft of pale stone ending in a row of
// corbels and a sloped stone roof up to the octagon; the octagonal belfry, a tall pointed opening with its tracery on each of
// its eight faces, a gable over each and a crocketed pinnacle at every corner; a short tapering stage scaled like a pine
// cone; the open wrought-iron cupola with its bell; the iron spire, its cross and weathervane.
// tint: the colour of the distance over every colour (world.js town).
// Seen from 100-130 m, a pixel is 14-21 cm: nothing thinner than LINE, or it blinks as the camera jolts (owner, 1 Dec 2026).
import * as THREE from 'three';
import { Vox } from '../../../scene/models/voxel.js';
import { solid } from './solid.js';

const SHAFT = 9, TOP = 41, LINE = .4, FAR = .05; // FAR: how far its fighting details step apart (solid.js), 120 m off // the square shaft's side and the height of its cornice
const B = 3.9, BY = TOP + 1.6, BH = 16.5; // the belfry: its radius (to a corner), foot and height
const APO = B * Math.cos(Math.PI / 8); // from its axis to the middle of a face

// an upright prism of `sides` from y up h, radius r below and top above (to a corner), a face towards +z, flat-shaded;
// into its own Vox (pv below): unindexed, so it cannot merge with the boxes
function prism(v, sides, y, h, r, top, color) {
  const g = new THREE.CylinderGeometry(top, r, h, sides, 1).toNonIndexed();
  g.rotateY(Math.PI / sides);
  g.translate(0, y + h / 2, 0);
  g.computeVertexNormals();
  v.add(g, color, .02);
}

export function buildCampanar(tint = c => c) {
  const stone = tint('#d9d0bf'), stone2 = tint('#c4b9a4'), shade = tint('#a99d88'), hole = tint('#3b3530'), iron = tint('#2b2a30');
  const v = new Vox(), pv = new Vox();
  // the shaft, its courses, a narrow window high up, the corbel table and cornice, then the sloped roof up to the octagon
  v.box(0, 0, 0, SHAFT, TOP - 2, SHAFT, stone, .02);
  for (let y = 6; y < TOP - 4; y += 6) v.box(0, y, 0, SHAFT + .12, LINE, SHAFT + .12, stone2, 0);
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const at = (u, o = 0) => [nx * (SHAFT / 2 + o) + (nz ? u : 0), nz * (SHAFT / 2 + o) + (nx ? u : 0)];
    const plate = (u, y, w, h, c, o) => { const [x, z] = at(u, o); v.box(x, y, z, nx ? .3 : w, h, nz ? .3 : w, c, 0); };
    plate(0, 30, 1.1, 4, hole, .02); plate(0, 34, .6, .6, hole, .02);
    for (let i = 0; i < 9; i++) plate(-4 + i, TOP - 2.4, .5, .9, stone2, .1);
  }
  v.box(0, TOP - 1.6, 0, SHAFT + 1, .7, SHAFT + 1, stone2, .02).box(0, TOP - .9, 0, SHAFT + 1.4, .9, SHAFT + 1.4, stone, .02);
  prism(pv, 4, TOP, 1.6, (SHAFT + 1.2) * Math.SQRT1_2 * 1.08, B * 1.02, stone2);
  // the octagonal belfry
  prism(pv, 8, BY, BH, B, B, stone);
  prism(pv, 8, BY + 1.4, .4, B + .2, B + .2, stone2); // the ledge under the openings
  // one face's details, built on +z and turned round all eight
  const face = new Vox(), f = APO, w = 2 * B * Math.sin(Math.PI / 8); // f: the face's plane, w: its width
  face.box(0, BY + 2.1, f, w * .62, BH - 5.6, .3, hole, 0); // the opening, tall and slim
  for (let k = 0; k < 3; k++) face.box(0, BY + BH - 3.5 + k * .45, f, w * .62 * (1 - k * .3), .45, .3, hole, 0); // its pointed head
  face.box(0, BY + 2.1, f + .05, LINE, BH - 5.8, .3, stone, 0); // the mullion
  face.box(0, BY + BH - 4.7, f + .05, w * .5, .45, .3, stone, 0); // the tracery's sill, a trefoil over it
  for (const [x, y] of [[-.3, -4.2], [.3, -4.2], [0, -3.75]]) face.box(x, BY + BH + y, f + .05, .38, .38, .3, stone, 0);
  for (let k = 0; k < 6; k++) face.box(0, BY + BH - .5 + k * .5, f - .2, w * (1 - k * .17), .5, .5, stone2, 0); // the gable, stepped
  const one = solid(face, FAR), group = new THREE.Group();
  for (let k = 0; k < 8; k++) { const m = one.clone(); m.rotation.y = k * Math.PI / 4; group.add(m); }
  // a crocketed pinnacle on every corner
  for (let k = 0; k < 8; k++) {
    const a = (k + .5) * Math.PI / 4, px = Math.sin(a) * B, pz = Math.cos(a) * B;
    v.box(px, BY + BH - 1, pz, .55, 3.4, .55, stone, 0).box(px, BY + BH + 2.4, pz, .45, 1.4, .45, stone2, 0);
    for (const y of [.4, 1.5, 2.4]) v.box(px, BY + BH + y, pz, .85, LINE, .85, stone2, 0);
  }
  // the short stage tapering like a pine cone, its scales in courses, a parapet with little openings on top
  const SY = BY + BH;
  prism(pv, 8, SY, 4.6, 3.1, 2.3, stone);
  const coneAt = y => 3.1 - .8 * (y - SY) / 4.6; // the stage's radius at y
  for (let k = 0; k < 3; k++) { // three wide courses .18 out of it (flush, the faces fought; six thin ones shimmered as moiré)
    const y = SY + .4 + k * 1.4, h = .65;
    prism(pv, 8, y, h, coneAt(y) + .18, coneAt(y + h) + .18, shade);
  }
  prism(pv, 8, SY + 4.6, .9, 2.6, 2.6, stone2);
  const slot = new Vox().box(0, SY + 4.75, 2.4, .4, .45, .2, hole, 0).mesh();
  for (let k = 0; k < 8; k++) { const m = slot.clone(); m.rotation.y = k * Math.PI / 4; group.add(m); }
  // the wrought-iron cupola: ribs over the top, the bell hanging inside; then the spire, its cross and vane
  const CY = SY + 5.5, CR = 2.1;
  v.box(0, CY + .2, 0, .9, 1, .9, tint('#6e5a3a'), 0);
  const rib = new Vox();
  for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; rib.box(CR * Math.cos(a), CY + CR * 1.35 * Math.sin(a), 0, LINE, .45, LINE, iron, 0); }
  const ribMesh = solid(rib, FAR);
  for (let k = 0; k < 8; k++) { const m = ribMesh.clone(); m.rotation.y = k * Math.PI / 4; group.add(m); }
  prism(pv, 8, CY - .2, LINE, CR + .15, CR + .15, iron); // the ring the ribs stand on
  const spire = CY + CR * 1.35;
  v.box(0, spire, 0, LINE, 7, LINE, iron, 0).box(0, spire + 1, 0, .8, .8, .8, iron, 0).box(0, spire + 5.4, 0, 1.8, LINE, LINE, iron, 0); // spire, knop, cross
  v.box(.8, spire + 3.8, 0, 1.6, .5, LINE / 2, iron, 0); // the weathervane, its flat side to the camera
  group.add(solid(v, FAR), pv.mesh());
  return group;
}
