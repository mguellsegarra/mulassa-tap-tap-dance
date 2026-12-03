// Sant Joan de Valls, in metres from photographs. The square shaft, octagonal belfry, stone pinya and open iron
// crown keep their real proportions. The masonry and metalwork use shapes large enough to read from the road.
// tint: the colour of the distance over every colour (world.js town).
// Seen from 100-130 m, a pixel is 14-21 cm: nothing thinner than LINE/IRON_LINE, or it blinks as the camera jolts (owner, 1 Dec 2026).
import * as THREE from 'three';
import { Vox, MAT } from '../../../scene/models/voxel.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildBelfryGeometry, buildBelfryLightPanes } from './campanar-belfry.js';
import { solid } from './solid.js';

const SHAFT = 9, TOP = 39.2, LINE = .4, IRON_LINE = .5, FAR = .05; // SHAFT kept at 9 m so tower-clock.js (FACE=4.5, Y=32.25) sits flush
const B = 4.22, BY = TOP + 1.25, BH = 15.10; // plinth circumradius, foot and belfry wall height
const SY = BY + BH, SH = 6.00, DRUM_H = 1.65; // stone cone ("pinya") and octagonal crown below the iron
const CY = SY + SH + DRUM_H, CR = 1.90, CH = 2.45; // wrought-iron openwork cupola

// an upright prism of `sides` from y up h, radius r below and top above (to a corner), a face towards +z, flat-shaded;
// into its own Vox (pv below): unindexed, so it cannot merge with the boxes
function prism(v, sides, y, h, r, top, color) {
  const g = new THREE.CylinderGeometry(top, r, h, sides, 1).toNonIndexed();
  g.rotateY(Math.PI / sides);
  g.translate(0, y + h / 2, 0);
  g.computeVertexNormals();
  v.add(g, color, 0);
}

// Each bent rib is a continuous iron strap. Gaps between separate voxels flash sky as the camera moves.
function ironStraps(v, profile, count, color) {
  const strap = new THREE.ExtrudeGeometry(profile, { depth: IRON_LINE, bevelEnabled: false });
  strap.translate(0, 0, -IRON_LINE / 2);
  for (let i = 0; i < count; i++) v.add(strap.clone().rotateY(i * 2 * Math.PI / count), color, 0);
  strap.dispose();
}

function squareShaft(stone, stone2, shade, hole) {
  const v = new Vox(), pv = new Vox();
  // the square shaft, its ashlar courses, corner quoins, corbel table, cornice and crisp sloped roof up to the octagon
  v.box(0, 0, 0, SHAFT, TOP - 1.12, SHAFT, stone, .02); // backing stone between the corbels, right up to the cornice
  for (const y of [6, 12, 18, 24, 29.2, 35.6]) v.box(0, y, 0, SHAFT + .12, LINE, SHAFT + .12, stone2, 0);
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const at = (u, o = 0) => [nx * (SHAFT / 2 + o) + (nz ? u : 0), nz * (SHAFT / 2 + o) + (nx ? u : 0)];
    const plate = (u, y, w, h, c, o) => { const [x, z] = at(u, o); v.box(x, y, z, nx ? .3 : w, h, nz ? .3 : w, c, 0); };
    if (nz !== 1) {
      plate(0, 30.2, .80, 2.8, hole, .02);
      plate(0, 33.1, .48, .48, hole, .02);
    }
    for (let i = 0; i < 9; i++) plate(-4 + i, TOP - 1.95, .48, .85, stone2, .12);
  }
  v.box(0, TOP - 1.20, 0, SHAFT + .80, .55, SHAFT + .80, stone2, .02).box(0, TOP - .68, 0, SHAFT + 1.12, .68, SHAFT + 1.12, stone, .02);
  // The square roof must support the octagon out to its flats; the square's radius is measured to a corner.
  const seatHalfWidth = B * Math.cos(Math.PI / 8) + .15;
  prism(pv, 4, TOP, BY - TOP, (SHAFT + 1.04) * Math.SQRT1_2, seatHalfWidth * Math.SQRT2, shade);
  return [solid(v, FAR).geometry.toNonIndexed(), pv.mesh().geometry];
}

export function buildCampanar(tint = c => c) {
  const stone = tint('#d9d0bf'), stone2 = tint('#c4b9a4'), shade = tint('#a99d88'), hole = tint('#3b3530'), iron = tint('#2b2a30');
  const parts = squareShaft(stone, stone2, shade, hole);
  const v = new Vox(), pv = new Vox();
  const belfry = buildBelfryGeometry(BY, BH, B, tint);

  // Three courses of slightly darker stone keep the pinya legible behind the front gables.
  const course = SH / 3;
  prism(pv, 8, SY, course, 3.45, 3.16, stone2);
  prism(pv, 8, SY + course, course, 2.98, 2.70, stone2);
  prism(pv, 8, SY + 2 * course, course, 2.50, 2.00, stone2);
  const DY = SY + SH;
  prism(pv, 8, DY, DRUM_H - .42, 2.00, 2.00, stone2);
  prism(pv, 8, CY - .42, .42, 2.14, 2.14, stone);

  // Four angular ribs leave sky visible around the bell, even at the far end of the road.
  prism(pv, 6, CY + .45, 1.05, .58, .34, tint('#5c4b34'));
  const half = IRON_LINE / 2, rib = new THREE.Shape();
  rib.moveTo(CR + half, CY);
  rib.lineTo(CR + half, CY + .75);
  rib.lineTo(1.25, CY + 2.05);
  rib.lineTo(0, CY + CH + .20);
  rib.lineTo(0, CY + CH - .34);
  rib.lineTo(.90, CY + 1.67);
  rib.lineTo(CR - half, CY + .60);
  rib.lineTo(CR - half, CY);
  rib.closePath();
  ironStraps(pv, rib, 4, iron);
  prism(pv, 8, CY, .36, CR + .12, CR + .12, iron);

  const spire = CY + CH;
  // The pierced diamond, compass bar and vane distinguish Sant Joan's spire on the skyline.
  const cage = new THREE.Shape();
  cage.moveTo(0, spire);
  cage.lineTo(.84 + half, spire + 1.04);
  cage.lineTo(0, spire + 2.08);
  cage.lineTo(0, spire + 1.66);
  cage.lineTo(.84 - half, spire + 1.04);
  cage.lineTo(0, spire + .42);
  cage.closePath();
  ironStraps(pv, cage, 2, iron);
  v.box(0, spire + 1.84, 0, IRON_LINE, 5.76, IRON_LINE, iron, 0);
  v.box(0, spire + 3.72, 0, 1.80, .40, .40, iron, 0);
  v.box(0, spire + 5.34, 0, 2.38, .38, .38, iron, 0);

  // The front bay faces +Z, on the same axis as the shaft, clock and iron crown.
  parts.push(belfry, solid(v, FAR).geometry.toNonIndexed(), pv.mesh().geometry);
  for (const g of parts) g.deleteAttribute('uv');
  const tower = new THREE.Group();
  tower.add(new THREE.Mesh(mergeGeometries(parts), MAT));
  for (const g of parts) g.dispose();
  return tower;
}

// The warm light sits behind the openings on the same axis as the stonework.
export function addLaneTowerLights(group, material) {
  const parts = buildBelfryLightPanes(BY, BH, B);
  const panes = new THREE.Mesh(mergeGeometries(parts), material);
  group.add(panes);
  for (const g of parts) g.dispose();
}

export function createLaneTowerMaterial(flood) {
  const m = MAT.clone();
  m.fog = false;
  m.onBeforeCompile = sh => {
    sh.uniforms.uFlood = flood;
    sh.vertexShader = 'varying vec3 vTowerP;\nvarying vec3 vTowerN;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvTowerP = position;\nvTowerN = normalize(mat3(modelMatrix) * normal);'
    );
    sh.fragmentShader = `
uniform float uFlood;
varying vec3 vTowerP;
varying vec3 vTowerN;
` + sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
// Centre the warm uplight on the clock face so both side bays get the same flood. The game's amber, with shadows
// where Sant Joan's photographs show them.
if (uFlood > 0.001) {
  vec3 n = normalize(vTowerN);
  float y = vTowerP.y;
  float luma = dot(vColor.rgb, vec3(0.3, 0.59, 0.11));
  float isStone = smoothstep(0.18, 0.42, luma); // deep dark openings stay unlit; recessed shadow stone gets warm bounce
  float dir = max(0.0, dot(n, normalize(vec3(0.0, -0.24, 0.92))));
  float upShade = 1.0 - 0.36 * max(0.0, n.y); // sloped roof & horizontal ledges face away from ground spotlights
  float facing = (0.30 + 0.76 * dir) * upShade;
  // above the shaft the lamps sit front-left: each octagon facet a step darker going round to the right
  float facet = max(0.0, dot(n.xz, vec2(-0.5, 0.866)));
  facing *= mix(1.0, mix(0.62, 1.0, facet * facet), step(40.3, y));

  // Single amber stone hue across the whole tower: cornice shadow band, warm belfry piers & pinecone-base uplight behind gables
  vec3 height = (y - vec3(38.05, 40.55, 58.35)) / vec3(1.25, 1.0, 1.85);
  vec3 bands = exp(-height * height);
  float cornice = 1.0 - 0.46 * bands.x;
  float belfryBase = 1.0 - 0.22 * bands.y;
  float falloff = mix(1.06, 0.78, clamp(y / 39.2, 0.0, 1.0));
  float crown = 1.0 + 0.36 * bands.z;
  // shadow under the belfry's top cornice and the drum's cap; the pinya darker behind the gables
  vec2 under = (y - vec2(54.75, 62.45)) / vec2(0.8, 0.35);
  float ledge = 1.0 - 0.30 * min(1.0, dot(exp(-under * under), vec2(1.0)));
  // the pinya, darker so the gables stand out: inside the leaning gables' backs, by distance to the octagon's faces (both face +z)
  vec2 xz = abs(vTowerP.xz);
  float apothem = max(max(xz.x, xz.y), (xz.x + xz.y) * 0.7071);
  float pinya = 1.0 - 0.30 * step(55.6, y) * step(apothem, max(3.47 - 0.24 * (y - 55.55), 2.4));
  float belowIron = 1.0 - smoothstep(62.8, 63.6, y);
  // The same amber uplight catches the wrought-iron cupola, bell and cross above the stone drum so they read against the night sky.
  float isIron = smoothstep(63.15, 63.25, y) * (1.0 - smoothstep(0.30, 0.45, luma));
  float ironFalloff = mix(1.0, 0.80, clamp((y - 63.2) / 10.0, 0.0, 1.0));
  float ironShade = (0.42 + 0.58 * dir + 0.30 * max(0.0, -n.y)) * upShade;
  float bellLift = mix(1.0, 1.22, smoothstep(0.18, 0.22, luma));
  outgoingLight *= mix(1.0, 0.58, uFlood * max(isStone, isIron));
  outgoingLight += vColor.rgb * vec3(1.00, 0.48, 0.12) * (1.88 * falloff * cornice * belfryBase * crown * ledge * pinya * belowIron * facing * isStone * uFlood);
  outgoingLight += vec3(1.00, 0.52, 0.14) * (0.44 * ironFalloff * ironShade * bellLift * isIron * uFlood);
}
#include <opaque_fragment>`
    );
  };
  return m;
}
