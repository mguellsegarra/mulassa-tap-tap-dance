// The octagonal belfry of Sant Joan. A widening stone course carries its eight bays above the straight plinth.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI8 = Math.PI / 8, PI4 = Math.PI / 4, COS8 = Math.cos(PI8);
const SILL = 3.26, APEX = 13.78, WALL_DEPTH = .52, OPEN = .92;
const wallRadius = B => B + .40;

// Non-indexed, UV-free BufferGeometry with vertex colours split between front faces (n.z > 0.5) and reveals and sides.
function prepare(raw, frontHex, sideHex = frontHex) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const n = g.attributes.normal, count = g.attributes.position.count;
  const cFront = new THREE.Color(frontHex), cSide = new THREE.Color(sideHex);
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const c = n.getZ(i) > 0.5 ? cFront : cSide;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function prismGeo(sides, y, h, rBot, rTop, hex, spin = Math.PI / sides) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, sides, 1);
  g.rotateY(spin);
  g.translate(0, y + h / 2, 0);
  return prepare(g, hex, hex);
}

// The wall's solid corners are the piers between openings. A single stone gable caps each face.
function bayGeometry(w, bh, apo, pal) {
  const hw = w / 2, wall = new THREE.Shape();
  wall.moveTo(-hw, SILL - .06);
  wall.lineTo(hw, SILL - .06);
  wall.lineTo(hw, bh);
  wall.lineTo(-hw, bh);
  wall.closePath();

  const opening = new THREE.Path();
  opening.moveTo(OPEN, SILL);
  opening.lineTo(OPEN, 11.12);
  opening.lineTo(OPEN * .78, 11.97);
  opening.lineTo(0, APEX);
  opening.lineTo(-OPEN * .78, 11.97);
  opening.lineTo(-OPEN, 11.12);
  opening.lineTo(-OPEN, SILL);
  opening.closePath();
  wall.holes.push(opening);

  const bay = new THREE.ExtrudeGeometry(wall, { depth: WALL_DEPTH, bevelEnabled: false });
  bay.translate(0, 0, apo - WALL_DEPTH);
  const outside = prepare(bay, pal.stone, pal.reveal);
  // The gable leans towards the cone above the cornice. Its base is a separate edge so the wall below stays planar.
  const outline = new THREE.Shape();
  outline.moveTo(-hw, 0);
  outline.lineTo(hw, 0);
  outline.lineTo(0, 3.48); // a sharp apex, on the same slopes; a flat top read as broken against the darker pinya
  outline.closePath();
  const gable = new THREE.ExtrudeGeometry(outline, { depth: WALL_DEPTH, bevelEnabled: false });
  const vertices = gable.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, vertices.getZ(i) - .30 * vertices.getY(i));
  }
  gable.translate(0, bh, apo - WALL_DEPTH);
  const pediment = prepare(gable, pal.stone, pal.reveal);

  // The pierced tympanum is keyed into both jambs. Two broad cusps shorten the clear opening
  // to the photographed proportions, with one cross cut all the way through the stone.
  const cap = new THREE.Shape();
  cap.moveTo(-OPEN - .06, 10.83);
  cap.lineTo(-OPEN - .06, 11.20);
  cap.lineTo(-OPEN * .80, 12.02);
  cap.lineTo(0, APEX + .18);
  cap.lineTo(OPEN * .80, 12.02);
  cap.lineTo(OPEN + .06, 11.20);
  cap.lineTo(OPEN + .06, 10.83);
  cap.lineTo(.49, 11.60);
  cap.lineTo(0, 10.78);
  cap.lineTo(-.49, 11.60);
  cap.closePath();
  const cross = new THREE.Path();
  const cy = 12.40;
  cross.moveTo(-.17, cy - .52);
  for (const [x, dy] of [[.17, -.52], [.17, -.17], [.43, -.17], [.43, .17], [.17, .17],
    [.17, .52], [-.17, .52], [-.17, .17], [-.43, .17], [-.43, -.17], [-.17, -.17]]) cross.lineTo(x, cy + dy);
  cross.closePath();
  cap.holes.push(cross);
  const insert = new THREE.ExtrudeGeometry(cap, { depth: .23, bevelEnabled: false });
  insert.translate(0, 0, apo - .43);
  const tympanum = prepare(insert, pal.edge, pal.reveal);
  const joined = mergeGeometries([outside, pediment, tympanum]);
  outside.dispose();
  pediment.dispose();
  tympanum.dispose();
  return joined;
}

export function buildBelfryGeometry(BY, BH, B, tint) {
  const pal = {
    stone: tint('#d9d0bf'),
    edge: tint('#c4b8a4'),
    reveal: tint('#aa9d89'),
    chamber: tint('#252126'),
  };
  const R = wallRadius(B), apo = R * COS8, w = 2 * R * Math.sin(PI8);
  const all = [
    prismGeo(8, BY, 2.08, B, B, pal.stone),
    prismGeo(8, BY + 2.08, .74, B, R + .14, pal.stone),
    prismGeo(8, BY + 2.82, SILL - 2.82, R + .14, R + .14, pal.edge),
    prismGeo(8, BY + SILL, BH - SILL, (apo - WALL_DEPTH - .15) / COS8, (apo - WALL_DEPTH - .15) / COS8, pal.chamber),
    prismGeo(8, BY + BH - .38, .40, R + .13, R + .13, pal.edge),
  ];

  const bay = bayGeometry(w, BH, apo, pal).translate(0, BY, 0);
  for (let k = 0; k < 8; k++) all.push(bay.clone().rotateY(k * PI4));

  const merged = mergeGeometries(all);
  for (const g of [bay, ...all]) g.dispose();
  return merged;
}

// The pane fills the chamber behind its angled stone reveals. Its top edge is hidden above the arch apex.
export function buildBelfryLightPanes(BY, BH, B) {
  const z = wallRadius(B) * COS8 - WALL_DEPTH - .03;
  const halfWidth = z * Math.tan(PI8);
  const xs = [-halfWidth, -OPEN * .56, OPEN * .56, halfWidth];
  const rows = [
    [BY + SILL - .04, '#8a6238', '#d6aa6c'],
    [BY + 4.65, '#b88a55', '#f2d39c'],
    [BY + 7.30, '#8f6a45', '#d9b07a'],
    [BY + 10.2, '#463542', '#6e5444'],
    [BY + BH, '#141823', '#141823'],
  ];
  const pos = [], col = [], indices = [];
  for (const [y, edge, middle] of rows) {
    for (let i = 0; i < xs.length; i++) {
      pos.push(xs[i], y, z);
      new THREE.Color(i === 0 || i === xs.length - 1 ? edge : middle).toArray(col, col.length);
    }
  }
  for (let r = 0; r < rows.length - 1; r++) {
    for (let s = 0; s < xs.length - 1; s++) {
      const bottom = r * xs.length + s, top = bottom + xs.length;
      indices.push(bottom, bottom + 1, top + 1, bottom, top + 1, top);
    }
  }
  const base = new THREE.BufferGeometry();
  base.setIndex(indices);
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  base.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const out = [];
  for (let k = 0; k < 8; k++) out.push(base.clone().rotateY(k * PI4));
  base.dispose();
  return out;
}
