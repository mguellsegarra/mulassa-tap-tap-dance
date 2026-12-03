// From the road, the centre arch sits over the clock and the two side openings mirror each other.
import assert from 'node:assert/strict';
import { Box3, Group, MeshBasicMaterial, Raycaster, ShaderLib, Vector3 } from 'three';
import { addLaneTowerLights, buildCampanar, createLaneTowerMaterial } from '../../src/jocs/games/lane/campanar.js';
import { addLaneClock } from '../../src/jocs/games/lane/tower-clock.js';

const tower = buildCampanar(), clock = new Group(), light = new MeshBasicMaterial();
addLaneClock(clock);
tower.add(clock);
addLaneTowerLights(tower, light);
tower.updateMatrixWorld(true);
const clockX = new Box3().setFromObject(clock).getCenter(new Vector3()).x;

// Scan across the straight jambs. A visible light pane behind the stone marks an actual opening.
const ray = new Raycaster(new Vector3(0, 48, 120), new Vector3(0, 0, -1));
const step = .05, spans = [];
let current;
for (let i = -100; i <= 100; i++) {
  const x = step * i;
  ray.ray.origin.x = clockX + x;
  if (ray.intersectObject(tower)[0]?.object.material !== light) {
    current = null;
    continue;
  }
  if (!current) spans.push(current = { left: x, right: x });
  current.right = x;
}

assert.equal(spans.length, 3, 'three distinct openings face the road');
const [left, centre, right] = spans;
assert.ok(Math.abs((centre.left + centre.right) / 2) <= step, 'the centre arch is aligned with the clock');
assert.ok(Math.abs(left.left + right.right) <= step && Math.abs(left.right + right.left) <= step,
  'the side openings have matching widths and offsets from the clock');

// Each gable over the belfry ends in a point (a flat top read as broken): just under its apex (59.03 m) the front
// gable, 3 m or more out from the axis, ahead of the pinya, is only a sliver wide.
const tip = new Raycaster(new Vector3(0, 58.93, 120), new Vector3(0, 0, -1));
let tipWidth = 0;
for (let x = -.5; x <= .5; x += .01) {
  tip.ray.origin.x = x;
  if (tip.intersectObject(tower)[0]?.point.z > 3) tipWidth += .01;
}
assert.ok(tipWidth > 0 && tipWidth < .15, `the front gable rises to a sharp apex (width ${tipWidth.toFixed(2)} m)`);

// Night floodlight stays gated by uFlood (day unchanged) and reaches the wrought-iron top above the stone drum (y >= 63.2).
const flood = { value: 0 }, mat = createLaneTowerMaterial(flood), sh = { ...ShaderLib.lambert, uniforms: {} };
mat.onBeforeCompile(sh);
assert.equal(sh.uniforms.uFlood, flood, 'the tower floodlight reuses the shared uFlood uniform');
assert.deepEqual(Object.keys(sh.uniforms), ['uFlood'], 'no extra per-frame uniforms on the tower material');
assert.match(sh.fragmentShader, /if\s*\(\s*uFlood\s*>\s*0\.001\s*\)/, 'daytime lighting skips the floodlight block');
assert.match(sh.fragmentShader, /isIron[\s\S]*outgoingLight\s*\+=\s*vec3\([^)]+\)\s*\*\s*\([^;]*isIron\s*\*\s*uFlood\)/,
  'the wrought-iron top receives warm floodlight driven by uFlood');

console.log('lane tower: three symmetric openings over the clock; pointed gables; night floodlight reaches the iron top');
