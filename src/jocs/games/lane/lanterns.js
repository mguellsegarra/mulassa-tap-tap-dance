// The paper lanterns (fanalets) the Nans and the Gegants carry at night. Each hangs by its cord from a real hand (the figure's
// `lanterns`: an anchor in the hand and the lantern's width in metres), plumb on the drum, swinging as that hand moves. Its light
// is shaded, not drawn on top: the people on the road get it in their own material (a soft falloff, from below), the road under
// it is brightened by the light's colour times its own (no disc of colour laid over the asphalt).
import * as THREE from 'three';
import { Vox, MAT } from '../../../scene/models/voxel.js';

const SLOTS = 8; // lanterns lighting the road's people at once: the nearest to the camera
const WARM = new THREE.Color('#ffa24a'), PAPER_LIGHT = new THREE.Color('#ffd392'), GRAVITY = 9.8;

// a lantern `w` m wide hanging from y = 0: the cord, a red rim, the paper, a red rim
function lanternGeometry(w) {
  const v = new Vox(), h = w * 1.25, rim = w * .12, cord = w * .6;
  v.box(0, -cord, 0, w * .06, cord, w * .06, '#3a2a1e', 0);
  v.box(0, -cord - rim, 0, w * 1.06, rim, w * 1.06, '#b3312c', 0);
  v.box(0, -cord - rim - h, 0, w, h, w, '#ffd081', 0);
  v.box(0, -cord - 2 * rim - h, 0, w * 1.06, rim, w * 1.06, '#b3312c', 0);
  return { geo: v.mesh().geometry, light: -cord - rim - h / 2 };
}

// the light on the ground, a square `r` m each way: a soft falloff from a lantern `h` m up, nothing left at its edges
function poolGeometry(r, h) {
  const geo = new THREE.PlaneGeometry(2 * r, 2 * r, 24, 24).rotateX(-Math.PI / 2), pos = geo.attributes.position, rgb = [];
  for (let i = 0; i < pos.count; i++) {
    const d2 = pos.getX(i) ** 2 + pos.getZ(i) ** 2, edge = Math.max(0, 1 - d2 / (r * r));
    const k = (h * h / (h * h + d2)) ** 1.5 * edge * edge;
    rgb.push(WARM.r * k, WARM.g * k, WARM.b * k);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return geo;
}

export function createLaneLanterns() {
  const paper = MAT.clone(), slots = Array.from({ length: SLOTS }, () => new THREE.Vector4());
  // Bright paper, a red rim and a dark cord, all in the same mesh.
  paper.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;');
  };
  // the road under the lantern: what is there times (1 + the light), so asphalt, paint and verge each keep their own colour
  const ground = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor });
  // how much of it a lit thing takes, and the soft knee over it: what stands right by it glows, never burns white. The runners
  // are seen from behind, their backs side-on to a lantern beside them: more of it, and a firmer knee for a hit's close range
  const LOOKS = { people: [1.65, .9, PAPER_LIGHT], runner: [2.5, 2, WARM] };
  const copies = new Map(); // a material and a look → its copy that takes the lanterns' light, its own colours kept
  function light(own, look = 'people') {
    const key = `${own.uuid} ${look}`, [gain, knee, tint] = LOOKS[look];
    if (!copies.has(key)) copies.set(key, Object.assign(own.clone(), { onBeforeCompile: catchLight(gain, knee, tint), customProgramCacheKey: () => `lane-lanterns ${look}` }));
    return copies.get(key);
  }
  const catchLight = (gain, knee, tint) => shader => {
    shader.uniforms.uLanterns = { value: slots };
    shader.vertexShader = 'varying vec3 vLaneAt, vLaneUp;\n' + shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvLaneAt = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLaneUp = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = `uniform vec4 uLanterns[${SLOTS}]; varying vec3 vLaneAt, vLaneUp;\n` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float lit = 0.0;
      for (int i = 0; i < ${SLOTS}; i++) {
        vec3 to = uLanterns[i].xyz - vLaneAt;
        float d2 = dot(to, to);
        // soft: half its strength 1.2 m off, gone by 5 m; the side away from it still gets some, from the paper all round
        lit += uLanterns[i].w * max(0.0, 1.0 - d2 / 25.0) / (1.0 + 0.7 * d2) * (0.3 + 0.7 * max(0.0, dot(vLaneUp, to) * inversesqrt(d2 + 1e-4)));
      }
      lit *= ${gain.toFixed(2)};
      outgoingLight += diffuseColor.rgb * vec3(${tint.r.toFixed(3)}, ${tint.g.toFixed(3)}, ${tint.b.toFixed(3)}) * 2.6 * lit / (1.0 + ${knee.toFixed(2)} * lit);
      #include <opaque_fragment>
    `);
  };
  const people = light(MAT);
  const kinds = new Map(); // a lantern's width → its shared geometry, and its pool's
  const kind = w => {
    if (!kinds.has(w)) kinds.set(w, { ...lanternGeometry(w), pool: poolGeometry(2.8 + 6 * w, .9) });
    return kinds.get(w);
  };
  let strength = 0;
  const q = new THREE.Quaternion(), back = new THREE.Quaternion(), ahead = new THREE.Vector3();

  return {
    illuminate(s) {
      strength = s;
      paper.visible = ground.visible = s > .001;
      paper.emissive.setRGB(1.35 * s, 1.25 * s, 1.55 * s);
      ground.color.setScalar(2.4 * s);
    },
    get strength() { return strength; },
    // the road's people take the lanterns' light in their own material (road.js swaps it for MAT); so do the runners as they
    // pass one (main.js), each of their materials in a copy of its own
    material: people,
    light,
    // every program the lanterns need, compiled with the scene at boot (world.js warm): empty meshes, nothing drawn
    primer() {
      const g = new THREE.Group();
      for (const m of [paper, people, ground]) { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.frustumCulled = false; g.add(o); }
      return g;
    },
    // a lantern for a hand, hung in `root` (the thing standing on the drum), outside the figure that moves
    hang(root, { hand, width }) {
      const { geo, light, pool } = kind(width), lamp = new THREE.Mesh(geo, paper), spot = new THREE.Mesh(pool, ground);
      lamp.castShadow = lamp.receiveShadow = false;
      lamp.rotation.order = 'YXZ';
      spot.renderOrder = -1; // under the blob shadows
      root.add(lamp, spot);
      // len: the pendulum, from the hand to the paper's middle; x, z: its swing (m); fresh: frames until the hand's speed is known
      return { root, hand, lamp, spot, len: -light, light, x: 0, z: 0, vx: 0, vz: 0, fresh: 2,
        at: new THREE.Vector3(), was: new THREE.Vector3(), vel: new THREE.Vector2(), glow: new THREE.Vector3() };
    },
    // each frame, after the figures' own moves: the lantern follows its hand and swings by the hand's acceleration
    follow(l, dt) {
      const at = l.at;
      l.hand.updateWorldMatrix(true, false);
      l.root.worldToLocal(l.hand.getWorldPosition(at));
      if (dt > 0) {
        const vx = (at.x - l.was.x) / dt, vz = (at.z - l.was.z) / dt;
        if (!l.fresh) {
          const w2 = GRAVITY / l.len, damp = 2.2;
          l.vx += (-w2 * l.x - damp * l.vx - (vx - l.vel.x) / dt) * dt;
          l.vz += (-w2 * l.z - damp * l.vz - (vz - l.vel.y) / dt) * dt;
          l.x = THREE.MathUtils.clamp(l.x + l.vx * dt, -.5 * l.len, .5 * l.len);
          l.z = THREE.MathUtils.clamp(l.z + l.vz * dt, -.5 * l.len, .5 * l.len);
        }
        if (l.fresh < 2) l.vel.set(vx, vz);
        l.fresh = Math.max(0, l.fresh - 1);
      }
      l.was.copy(at);
      l.lamp.position.copy(at);
      // it turns with the hand that holds it, and hangs plumb on the drum but for its swing
      l.hand.getWorldQuaternion(q).premultiply(back.copy(l.root.quaternion).invert());
      ahead.set(0, 0, 1).applyQuaternion(q);
      l.lamp.rotation.set(-Math.asin(l.z / l.len), Math.atan2(ahead.x, ahead.z), Math.asin(l.x / l.len));
      l.lamp.updateMatrixWorld();
      l.lamp.localToWorld(l.glow.set(0, l.light, 0));
      l.spot.position.set(at.x + l.x, .05, at.z + l.z);
    },
    // the lanterns nearest the camera (the drum's front: the highest world z) light the people
    shine(lamps) {
      lamps.sort((a, b) => b.glow.z - a.glow.z);
      slots.forEach((s, i) => (lamps[i] ? s.set(lamps[i].glow.x, lamps[i].glow.y, lamps[i].glow.z, strength) : s.set(0, 0, 0, 0)));
    },
  };
}
