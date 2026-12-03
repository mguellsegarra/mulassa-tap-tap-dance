// The road into Valls on a drum that turns under the Mulassa (rules.js R): the fields are built flat, along a strip as long
// as the drum's rim, then wrapped round it. The road, its edges and the grass are plain cylinders that need not turn.
// Beyond the horizon stand the campanar, the sun and the clouds.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Vox, MAT } from '../../../scene/models/voxel.js';
import { bootBudget, yieldBoot } from '#plassa/boot.js';
import { addLaneClock } from './tower-clock.js';
import { createLaneTime } from './solar-time.js';
import { laneLookBuffer } from './daycycle.js';
import { laneGlowMat, laneQuad, setLaneGlow } from './lights.js';
import { createLaneSky } from './sky.js';
import { createLaneClouds } from './clouds.js';
import { createLaneLamps, bakeLaneLampLight, lightLaneBand, lightLaneScenery } from './fanals.js';
import { createLaneLanterns } from './lanterns.js';
import { buildCampanar, addLaneTowerLights, createLaneTowerMaterial } from './campanar.js';
import { R, LANES } from './rules.js';

export const SKY = 0x8fd0f5;
const RIM = 2 * Math.PI * R; // metres round the drum: the land repeats after them
const ROAD = 4.1, EDGE = 3.55; // the road's half width and where its edge lines run
const FIELD_FROM = 5.6, FIELD_TO = 28;
// Valls far off at the start, and how near it comes as the metres add up (TOWN_HALF: metres to cover half the way)
const SUN_K = 1.45; // the sun stands behind the clouds
const TOWN_Z = -122, TOWN_Y = -36, TOWN_NEAR_Z = -102, TOWN_NEAR_Y = -35, TOWN_HALF = 900;
const P = { asphalt: '#8d8680', line: '#fff6e0', grass: ['#a6cc72', '#98c264', '#b2d37e'], earth: '#a8744a', earth2: '#946540', calcot: '#5aa55a', calcotTip: '#8fd06f',
  sand: '#c79a64', vine: '#5c8f3a', vineLeaf: '#7fb24a', post: '#6b4a2b', hazel: ['#4f8f3c', '#5c9d44', '#467f35'], trunk: '#6b4a2b', stone: '#d9c39a', stone2: '#c6ad80',
  roof: '#c0704a', door: '#5C3119', window: '#2a2420', cypress: '#2f6b3a' };

function seeded(seed) { // the same land every time
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];

// Wraps a flat strip round the drum: z (0 … -RIM, further ahead as it falls) becomes the angle, y the height off the rim.
function wrap(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const a = -p.getZ(i) / R, r = R + p.getY(i), c = Math.cos(a), s = Math.sin(a);
    p.setXYZ(i, p.getX(i), r * c, -r * s);
    if (n) { const ny = n.getY(i), nz = n.getZ(i); n.setXYZ(i, n.getX(i), ny * c + nz * s, -ny * s + nz * c); }
  }
  geo.computeBoundingSphere();
  return geo;
}
// A long thing along the strip, in short pieces: a long box would cut straight through the drum's curve.
function along(v, x, y, z0, z1, w, h, color, jitter = 0) {
  for (let z = z0; z > z1; z -= 2.5) { const len = Math.min(2.5, z - z1); v.box(x, y, z - len / 2, w, h, len, color, jitter); }
}

// A field beside the road, x0..x1 out from it on one side (dir), z0..z1 along it.
function calcots(v, dir, x0, x1, z0, z1, r) { // ridged rows of calçots on dark earth
  along(v, dir * (x0 + x1) / 2, 0, z0, z1, x1 - x0, .08, P.earth, .02);
  for (let x = x0 + 1; x < x1 - .5; x += 1.8) {
    along(v, dir * x, .08, z0 - .5, z1 + .5, .7, .2, P.earth2);
    for (let z = z0 - 1; z > z1 + 1; z -= 1.3 + r() * .5) v.box(dir * x, .26, z, .3, .5 + r() * .3, .3, r() < .3 ? P.calcotTip : P.calcot, .05);
  }
}
function vines(v, dir, x0, x1, z0, z1, r) { // a vineyard: low vines on posts, in rows
  along(v, dir * (x0 + x1) / 2, 0, z0, z1, x1 - x0, .08, P.sand, .02);
  for (let x = x0 + 1.2; x < x1 - .5; x += 2.6) {
    for (let z = z0 - 1; z > z1 + 1; z -= 1.7) {
      v.box(dir * x, .08, z, .12, .7, .12, P.post, 0);
      v.box(dir * x, .6, z, .6, .55 + r() * .25, 1, r() < .5 ? P.vine : P.vineLeaf, .06);
    }
  }
}
function tree(v, x, z, r, s = 1) { // a hazel: a round crown of boxes on a short trunk
  v.box(x, 0, z, .35 * s, 1.2 * s, .35 * s, P.trunk, 0);
  const c = pick(r, P.hazel);
  v.box(x, 1 * s, z, 2.2 * s, 1.4 * s, 2.2 * s, c, .05);
  v.box(x, 1.3 * s, z, 1.6 * s, 1.6 * s, 2.6 * s, c, .05);
  v.box(x, 1.33 * s, z, 2.6 * s, 1.04 * s, 1.6 * s, c, .05); // inset top/bottom so no coplanar z-fighting with the other two boxes
}
function grove(v, dir, x0, x1, z0, z1, r) {
  for (let x = x0 + 2; x < x1 - 1; x += 4.5) for (let z = z0 - 2.5; z > z1 + 1; z -= 4.5) tree(v, dir * (x + r() - .5), z + r() - .5, r, .9 + r() * .3);
}
function masia(v, x, z, r, windows) { // a masia: a stone block under a stepped tile roof, small windows and its door towards the road's traveller
  const w = 7 + r() * 3, d = 5 + r() * 2, h = 4.5 + r() * 1.5;
  v.box(x, 0, z, w, h, d, P.stone, .03);
  for (let i = 0; i < 4; i++) v.box(x, h + i * .5, z, w + .6, .5, d + .6 - i * (d / 4), P.roof, .03);
  v.box(x, 0, z + d / 2 + .05, 1.4, 2.3, .1, P.door, 0);
  for (const wx of [-w / 3, w / 3]) for (const y of [1, 3]) {
    v.box(x + wx, y, z + d / 2 + .05, .7, .9, .1, P.window, 0);
    windows.push(laneQuad(x + wx, y + .45, z + d / 2 + .14, .7, .9, '#ffd28a'));
  }
  v.box(x + w / 2 - 1, h, z - d / 4, .7, 2.2, .7, P.stone2, 0); // the chimney
}
function cypress(v, x, z, r) {
  const h = 5 + r() * 3;
  v.box(x, 0, z, .3, .8, .3, P.trunk, 0);
  v.box(x, .6, z, 1.1, h * .7, 1.1, P.cypress, .05);
  v.box(x, .6 + h * .7, z, .7, h * .3, .7, P.cypress, .05);
}

// Everything that turns with the drum, split into angular sectors so Three.js frustum-culls the 70-75% behind/under the horizon.
async function land(r, windows, dashes, material) {
  const checkpoint = bootBudget();
  const SECTORS = 8, SLICE = RIM / SECTORS;
  const parts = Array.from({ length: SECTORS }, () => new Vox());
  const at = z => parts[Math.floor((((-z % RIM) + RIM) % RIM) / SLICE)];
  const v = { box(x, y, z, w, h, d, color, jitter = 0.04) { at(z).box(x, y, z, w, h, d, color, jitter); return this; } };
  for (const x of [(LANES[0] + LANES[1]) / 2, (LANES[1] + LANES[2]) / 2]) for (let i = 0; i < 48; i++) dashes.box(x, 0, -i * RIM / 48 - 1.1, .34, .03, 2.2, P.line, 0); // the lane dashes
  for (const s of [-1, 1]) {
    for (let z = 0; z > -RIM;) { // fields, a new kind every stretch
      const len = Math.min(z + RIM, 18 + r() * 16), kind = r(), x1 = FIELD_FROM + 9 + r() * 6;
      (kind < .4 ? calcots : kind < .75 ? vines : grove)(v, s, FIELD_FROM, x1, z - .5, z - len + .5, r);
      (r() < .5 ? grove : vines)(v, s, x1 + 1, FIELD_TO, z - .5, z - len + .5, r);
      if (r() < .45) masia(v, s * (FIELD_FROM + 8 + r() * 12), z - len / 2, r, windows);
      if (r() < .6) along(v, s * (ROAD + 1.2), 0, z - 2, z - len * (.4 + r() * .5), .6, .7, P.stone2, .06); // a dry-stone wall
      z -= len;
      await checkpoint();
    }
    for (let z = -4; z > -RIM; z -= 10 + r() * 18) cypress(v, s * (ROAD + .8), z, r);
    for (let z = -1; z > -RIM; z -= 1.5 + r() * 3) v.box(s * (ROAD + .3 + r() * 1), 0, z, .3, .25 + r() * .3, .3, pick(r, P.grass), .08); // tufts on the verge
  }
  const g = new THREE.Group();
  for (const pv of parts) {
    if (!pv.g.length) continue;
    const m = pv.mesh();
    bakeLaneLampLight(m.geometry, ROAD, RIM);
    wrap(m.geometry);
    m.material = material;
    m.castShadow = m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    g.add(m);
    await checkpoint();
  }
  return g;
}

// A band of the drum's rim that needs no turning: one colour all the way round, shared material per colour.
const bandMats = new Map();
function band(x, width, color, lift = 0) {
  const g = new THREE.CylinderGeometry(R + lift, R + lift, width, 140, 1, true);
  g.rotateZ(Math.PI / 2);
  let mat = bandMats.get(color);
  if (!mat) { mat = new THREE.MeshLambertMaterial({ color }); bandMats.set(color, mat); }
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, -R, 0);
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}

export async function createWorld(scene, renderer, onLook = null) {
  const r = seeded(4137);
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(0xcfe9f7, 58, 140);
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0xf5e2c2, 1.15 * Math.PI);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xfff0d4, .55 * Math.PI);
  sunLight.position.set(6, 14, 8);
  scene.add(sunLight);

  const bands = [], lampPhase = { value: new THREE.Vector3() };
  function addBand(role, x, width, colour, lift = 0) {
    const mesh = band(x, width, colour, lift);
    lightLaneBand(mesh, ROAD, R, lampPhase);
    bands.push({ role, material: mesh.material, base: mesh.material.color.clone() });
    scene.add(mesh);
  }
  addBand('road', 0, ROAD * 2, P.asphalt);
  for (const s of [-1, 1]) addBand('line', s * EDGE, .24, P.line, .008);
  for (const s of [-1, 1]) addBand('land', s * (ROAD + 40), 80, P.grass[0], -.05);
  const drum = new THREE.Group(), windows = [], dashes = new Vox();
  drum.position.y = -R;
  const landMat = MAT.clone();
  lightLaneScenery(landMat, lampPhase);
  const fields = await land(r, windows, dashes, landMat);
  const stripes = dashes.mesh();
  stripes.material = MAT.clone();
  wrap(stripes.geometry);
  const lamps = laneGlowMat(), accents = laneGlowMat(0, THREE.NormalBlending), flood = { value: 0 };
  drum.add(fields, stripes, new THREE.Mesh(wrap(mergeGeometries(windows)), lamps));
  scene.add(drum);

  await yieldBoot();
  const towerMat = createLaneTowerMaterial(flood);
  const campanar = buildCampanar(c => new THREE.Color(c).lerp(new THREE.Color(SKY), .28).getStyle());
  campanar.traverse(m => { if (m.isMesh) { m.material = towerMat; m.castShadow = m.receiveShadow = false; } });
  addLaneTowerLights(campanar, accents);
  const setTime = addLaneClock(campanar);
  campanar.position.set(0, TOWN_Y, TOWN_Z);
  scene.add(campanar);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(9 * SUN_K, 40), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
  sun.position.set(26 * SUN_K, 5.2 + (22 - 5.2) * SUN_K, 8.8 + (-138 - 8.8) * SUN_K); // as it looked, farther: behind the clouds
  await yieldBoot();
  scene.add(sun);
  const clouds = createLaneClouds(scene, seeded(2046341489), renderer); // keep this sky independent of the scenery along the road

  const palette = laneLookBuffer(), sky = createLaneSky(scene, sun, palette, seeded);
  const setLamps = createLaneLamps(drum, landMat, wrap, ROAD, RIM, lampPhase);
  const lanterns = createLaneLanterns();
  const raw = import.meta.env?.DEV ? new URLSearchParams(location.search).get('m0') : null;
  const preview = raw?.trim() && Number.isFinite(Number(raw)) ? Math.max(0, Number(raw)) : null;
  const time = createLaneTime(new Date(), preview);
  let previous = -1, sink = 0, warming = false;
  function illuminate(metres, clock, snap = false, absolute = false) {
    if (snap || metres !== previous) {
      setTime(time.sample(metres, palette, absolute));
      scene.background.copy(palette.sky[3]);
      scene.fog.color.copy(palette.fog);
      hemi.color.copy(palette.hemiSky);
      hemi.groundColor.copy(palette.hemiGround);
      hemi.intensity = palette.hemi * Math.PI;
      sunLight.color.copy(palette.dir);
      sunLight.intensity = palette.dirI * Math.PI;
      landMat.color.copy(palette.land);
      stripes.material.color.copy(palette.line);
      for (const b of bands) b.material.color.copy(b.base).multiply(palette[b.role]);
      towerMat.color.copy(palette.campanar);
      clouds.illuminate(palette);
      setLaneGlow(lamps, palette.lamps);
      setLaneGlow(accents, palette.flood);
      flood.value = palette.flood;
      lanterns.illuminate(palette.lamps);
      if (!warming) onLook?.(palette, snap);
    }
    sky(palette, clock);
    setLamps(palette.lamps, snap || metres < previous);
    previous = metres;
  }
  return {
    lanterns,
    async warm(draw) {
      // Dusk brings both cloud materials, lantern light and the sun's afterglow into the boot draw.
      warming = true;
      illuminate(675, 0, true, true);
      try { await draw(); } finally { warming = false; illuminate(0, 0, true); }
    },
    resetTime() { time.reset(); previous = -1; }, // sample the new sky once, with the first frame's actual distance
    // Valls comes nearer with the run's metres (0 on the home): never reached, ever closer
    // lift: the camera's jolt (main.js), which the town rides, so the campanar holds still on the screen
    near(metres, lift = 0, clock = 0) {
      illuminate(metres, clock, previous < 0);
      const k = 1 - 2 ** (-(metres + (preview ?? 0)) / TOWN_HALF);
      campanar.position.set(0, TOWN_Y + (TOWN_NEAR_Y - TOWN_Y) * k - sink + lift, TOWN_Z + (TOWN_NEAR_Z - TOWN_Z) * k);
    },
    // The tower rises from behind the road, with its tip below the distance counter on each screen.
    fitTown(down, tall) { sink = down; campanar.scale.setScalar(tall); },
    // the drum turns `metres` of its rim towards the camera
    advance(metres, dt) {
      drum.rotation.x = (drum.rotation.x + metres / R) % (2 * Math.PI);
      clouds.advance(dt);
    },
  };
}

// Where a thing `d` metres of arc ahead of the drum's top stands, and how it leans back with the rim.
export function onDrum(obj, x, d) {
  const a = d / R;
  obj.position.set(x, R * Math.cos(a) - R, -R * Math.sin(a));
  obj.rotation.x = -a;
}
