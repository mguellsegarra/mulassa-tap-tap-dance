// No scene in here: lookAt(metres) → the look to draw (colours, lights, where the sun and the moon stand, how lit the
// night's lamps are). The same metres always give the same look, so a run needs no state and a replay none at all.
// The cycle repeats every LANE_LOOP metres (day's end → sunset → blue hour → night → first light → sunrise → morning → day);
// where a run enters it, and what time of day it shows, is solar-time.js's. LANE_SUNSET_FROM is only the old landmark (?m0=).
import { Color } from 'three';

const LANE_SCALE = 0.5; // twice as fast: one full day/night cycle every 2000 m (was 4000 m)
export const LANE_SUNSET_FROM = 700 * LANE_SCALE, LANE_LOOP = 4000 * LANE_SCALE;

const LANE_SUN = [37.7, 29.56]; // where world.js leaves the sun: the day's place, kept (x, y at its depth)
// multipliers may pass 1 (a floodlit stone under a dim sky): [hex, times]
const laneColor = v => (Array.isArray(v) ? new Color(v[0]).multiplyScalar(v[1]) : new Color(v));
const lanePalette = o => ({
  sky: o.sky.map(c => new Color(c)), // horizon, low, mid, top
  fog: new Color(o.fog ?? o.sky[0]), hemiSky: new Color(o.hemi[0]), hemiGround: new Color(o.hemi[1]), hemi: o.hemi[2], dir: new Color(o.dir[0]), dirI: o.dir[1],
  land: laneColor(o.land), road: laneColor(o.road), line: laneColor(o.line), campanar: laneColor(o.campanar), cloud: laneColor(o.cloud),
  sunColor: new Color(o.sun[0]), sunK: o.sun[1], sunGlow: laneColor(o.sun[2] ?? '#000000'),
  stars: o.stars ?? 0, lamps: o.lamps ?? 0, flood: o.flood ?? 0, moonO: o.moon ?? 0,
});

const LANE_W = '#ffffff';
const LANE_LOOKS = {
  // the game as it is today: every multiplier 1, a flat sky
  dia: lanePalette({ fog: '#cfe9f7', sky: ['#8fd0f5', '#8fd0f5', '#8fd0f5', '#8fd0f5'], hemi: ['#dfeeff', '#f5e2c2', 1.15], dir: ['#fff0d4', .55],
    land: LANE_W, road: LANE_W, line: LANE_W, campanar: LANE_W, cloud: LANE_W, sun: ['#fff3c4', 1] }),
  // golden hour: the sky still blue above, gold at the horizon, warm light on every face
  daurada: lanePalette({ sky: ['#ffe2ad', '#f6d6ae', '#a9d0ee', '#7dbdee'], hemi: ['#fff1e0', '#f3dcba', 1.08], dir: ['#ffd08f', .6],
    land: '#fff6ea', road: '#e3e9f6', line: LANE_W, campanar: '#fff1d9', cloud: '#ffe3c0', sun: ['#ffe69a', 1.12, ['#ffb45a', .35]] }),
  // orange to violet to deep blue, the campanar against the light
  posta: lanePalette({ sky: ['#ffb347', '#f47c4c', '#9c5e9b', '#3d4f99'], hemi: ['#eec3b4', '#a88078', .95], dir: ['#ff9a62', .5],
    land: '#e6cdc0', road: '#c9d1e6', line: '#fff0e6', campanar: '#573d4a', cloud: '#ffa583', sun: ['#ff7a36', 1.35, ['#ff7a30', .8]] }),
  // blue hour: the afterglow low down, the first stars, the lamps and the campanar's floodlights coming on
  blava: lanePalette({ sky: ['#e3896b', '#7b6aa9', '#2d4089', '#17255e'], hemi: ['#8b98d8', '#4b4468', .8], dir: ['#e0b592', .34],
    land: '#8088b4', road: '#a3a8cc', line: ['#e8ecff', 1.3], campanar: '#756684', cloud: '#5f649b',
    sun: ['#ff5a2a', 1.35, ['#ff6a3a', .25]], stars: .35, lamps: 1, flood: .55, moon: .9 }),
  // night: a moonlit blue that never goes black, the land darker than the road and what walks on it
  nit: lanePalette({ sky: ['#59405b', '#222957', '#0e183f', '#080e29'], hemi: ['#a4b4ec', '#80674e', .76], dir: ['#ffdaa6', .60],
    land: '#5f6ca6', road: '#929bc8', line: ['#e6ecff', 1.9], campanar: '#54506a', cloud: '#697893',
    sun: ['#ff5a2a', 1.3], stars: 1, lamps: 1, flood: 1, moon: 1 }),
  // first light: pink low down, the stars going, the floodlights still on
  alba: lanePalette({ sky: ['#f5b8a2', '#b990ba', '#4e60a5', '#263c80'], hemi: ['#b9b8e8', '#6c607c', .82], dir: ['#ffc7ae', .32],
    land: '#9da2c4', road: '#b8bbd6', line: ['#f1f3ff', 1.2], campanar: '#9a8293', cloud: '#c79cb8',
    sun: ['#ff8a5a', 1.3, ['#ff9a7a', .3]], stars: .25, lamps: 1, flood: .45, moon: .35 }),
  // sunrise, on the other side of the campanar: gold and pink, every light out
  sortida: lanePalette({ sky: ['#ffd6a3', '#f8baa5', '#9fbbe8', '#629adf'], hemi: ['#fff0e4', '#e9d0b6', 1], dir: ['#ffdcb2', .55],
    land: '#f8eee4', road: '#dfe6f4', line: LANE_W, campanar: '#ffead2', cloud: '#ffcbb9', sun: ['#ffd27c', 1.3, ['#ffb070', .7]] }),
  // morning: the day's look but for a paler horizon, while the sun climbs to its place
  mati: lanePalette({ sky: ['#d9e8f4', '#b6dcf4', '#93d1f5', '#8acdf5'], hemi: ['#e6efff', '#f4dfc0', 1.12], dir: ['#ffeccb', .55],
    land: '#fffaf2', road: LANE_W, line: LANE_W, campanar: '#fffaf0', cloud: '#fff4ea', sun: ['#fff0b8', 1.05, ['#ffd9a0', .15]] }),
};

// The loop, in metres since the first sunset began: [metres, look, the sun's place, the moon's, the sun's real altitude in degrees
// there (solar-time.js dates the keys with it; none for the middle of the night)]. Under the horizon (y < -70) a disc is out of sight
// behind the drum; the sun comes up on the left, passes over the top of the picture at noon and goes down on the right.
const LANE_UNDER = -82, LANE_ALT_RISE = -.833; // the sun's centre on the horizon, refraction and disc included (sunrise, sunset)
const LANE_KEYS = [
  [0, 'dia', LANE_SUN, [-42, LANE_UNDER], 15],
  [250, 'daurada', [37, -6], [-42, LANE_UNDER], 6],
  [500, 'posta', [35.5, -45], [-42, LANE_UNDER], LANE_ALT_RISE],
  [700, 'blava', [34, LANE_UNDER], [-42, -58], -6],
  [900, 'nit', [34, LANE_UNDER], [-38, 4], -12],
  [2100, 'nit', [-36, LANE_UNDER], [-23, 33], -12],
  [2350, 'alba', [-36, LANE_UNDER], [-21, 35], -6],
  [2600, 'sortida', [-36, -45], [-20, 36], LANE_ALT_RISE],
  [2800, 'mati', [-30, 22], [-20, 36], 6],
  [2950, 'mati', [-22, 30], [-20, 36], 10],
  [3100, 'dia', [-14, 36], [-42, LANE_UNDER], 15],
  [4000, 'dia', LANE_SUN, [-42, LANE_UNDER], 15],
].map(([m, ...rest]) => [m * LANE_SCALE, ...rest]);
export { LANE_KEYS };
export const laneLookBuffer = () => ({
  ...lanePalette({
    sky: [LANE_W, LANE_W, LANE_W, LANE_W], hemi: [LANE_W, LANE_W, 1], dir: [LANE_W, 1],
    land: LANE_W, road: LANE_W, line: LANE_W, campanar: LANE_W, cloud: LANE_W, sun: [LANE_W, 1],
  }),
  sun: [0, 0], moon: [0, 0],
});

const LANE_COLORS = ['fog', 'hemiSky', 'hemiGround', 'dir', 'land', 'road', 'line', 'campanar', 'cloud', 'sunColor', 'sunGlow'];
const LANE_NUMBERS = ['hemi', 'dirI', 'sunK', 'stars', 'lamps', 'flood', 'moonO'];

// → out filled with the look at `u` metres of the loop, 0 ≤ u < LANE_LOOP (out from laneLookBuffer(); nothing is allocated)
export function lookAtPhase(u, out = laneLookBuffer(), noonAltitude = 48) {
  let i = 0;
  while (i < LANE_KEYS.length - 2 && u >= LANE_KEYS[i + 1][0]) i++;
  const [m0, n0, s0, l0] = LANE_KEYS[i], [m1, n1, s1, l1] = LANE_KEYS[i + 1], f = Math.min(1, Math.max(0, (u - m0) / (m1 - m0)));
  const a = LANE_LOOKS[n0], b = LANE_LOOKS[n1];
  for (let k = 0; k < 4; k++) out.sky[k].copy(a.sky[k]).lerp(b.sky[k], f);
  for (const k of LANE_COLORS) out[k].copy(a[k]).lerp(b[k], f);
  for (const k of LANE_NUMBERS) out[k] = a[k] + (b[k] - a[k]) * f;
  for (let k = 0; k < 2; k++) { out.sun[k] = s0[k] + (s1[k] - s0[k]) * f; out.moon[k] = l0[k] + (l1[k] - l0[k]) * f; }
  if (m1 === LANE_LOOP) out.sun[1] += (noonAltitude - 15) * 1.5 * Math.sin(Math.PI * f); // the day's span: left → over the top → right
  return out;
}

// → out filled with the look at `metres` of a legacy run: the day until LANE_SUNSET_FROM, then the loop (the ?m0 landmarks:
// 0 = day, 600 = sunset, 700 = blue hour, 1000 = night). A run on the real clock goes through createLaneTime (solar-time.js) instead.
export const lookAt = (metres, out) => lookAtPhase((((metres - LANE_SUNSET_FROM) % LANE_LOOP) + LANE_LOOP) % LANE_LOOP, out);
