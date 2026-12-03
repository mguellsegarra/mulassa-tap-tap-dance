import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Vox } from '../../../scene/models/voxel.js';
import { setLaneGlow } from './lights.js';

const PAIRS = 16;
const LAMP_AMBER = new THREE.Color('#ffc36e');

// Two soft falloffs follow the rectangular pane. The opaque glass and iron in front keep their own colours.
function lampBloomMaterial() {
  const mat = new THREE.MeshBasicMaterial({ color: '#ffc577', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vBloomUv;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBloomUv = 2.0 * uv - 1.0;');
    shader.fragmentShader = 'varying vec2 vBloomUv;\n' +
      shader.fragmentShader.replace('#include <alphamap_fragment>', `
        vec2 p = abs(vBloomUv);
        vec2 nearGlass = 1.0 - smoothstep(vec2(0.13, 0.19), vec2(0.47, 0.55), p);
        vec2 fringe = 1.0 - smoothstep(vec2(0.10, 0.15), vec2(1.0), p);
        diffuseColor.a *= 0.62 * nearGlass.x * nearGlass.y + 0.25 * fringe.x * fringe.y;
      `);
  };
  return mat;
}

// The scenery and lamps share the same strip. Bake the light reaching each face once, before the strip is wrapped.
export function bakeLaneLampLight(geo, road, rim) {
  const pos = geo.attributes.position, normal = geo.attributes.normal, values = new Uint8Array(pos.count);
  const spacing = rim / PAIRS;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dx = (x < 0 ? -1 : 1) * (road + 1) - x, dy = 4.55 - pos.getY(i);
    const dz = (Math.floor(z / spacing) + .5) * spacing - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const facing = Math.max(0, dx * normal.getX(i) + dy * normal.getY(i) + dz * normal.getZ(i));
    values[i] = Math.round(255 * Math.min(1, 24 * facing / ((8 + d2) * Math.sqrt(Math.max(.01, d2)))));
  }
  geo.setAttribute('lampLight', new THREE.Uint8BufferAttribute(values, 1, true));
}

export function lightLaneScenery(material, phase) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uLaneLamps = phase;
    shader.uniforms.uLaneLampColor = { value: LAMP_AMBER };
    shader.vertexShader = 'attribute float lampLight; varying float vLampLight;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampLight = lampLight;');
    shader.fragmentShader = 'uniform vec3 uLaneLamps, uLaneLampColor; varying float vLampLight;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight += vColor.rgb * uLaneLampColor * (1.7 * vLampLight * uLaneLamps.z);
        #include <opaque_fragment>
      `);
  };
}

// Shade the asphalt, paint and verge themselves. The lamp rows turn with the drum while the road bands stand still.
export function lightLaneBand(mesh, road, radius, phase) {
  const geo = mesh.geometry, pos = geo.attributes.position, pattern = [];
  for (let i = 0; i < pos.count; i++) {
    const a = PAIRS * Math.atan2(-pos.getZ(i), pos.getY(i));
    pattern.push(Math.cos(a), Math.sin(a), pos.getX(i) + mesh.position.x);
  }
  geo.setAttribute('lampRow', new THREE.Float32BufferAttribute(pattern, 3));
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.uLaneLamps = phase;
    shader.uniforms.uLaneLampColor = { value: LAMP_AMBER };
    shader.vertexShader = 'attribute vec3 lampRow; varying vec3 vLampRow;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampRow = lampRow;');
    shader.fragmentShader = 'uniform vec3 uLaneLamps, uLaneLampColor; varying vec3 vLampRow;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        float across = abs(vLampRow.z) - ${(road + 1).toFixed(2)};
        float along2 = ${(2 * (radius / PAIRS) ** 2).toFixed(2)} * (1.0 + dot(vLampRow.xy, uLaneLamps.xy));
        float spill = 32.0 / (32.0 + across * across + 0.7 * along2);
        outgoingLight += diffuseColor.rgb * uLaneLampColor * (6.4 * spill * spill * uLaneLamps.z);
        #include <opaque_fragment>
      `);
  };
}

export function createLaneLamps(drum, landMat, wrap, road, rim, phase) {
  // fanals along the road: 16 pairs round the drum in 8 sectors. A sector comes and goes only while it is out of sight
  // behind the drum, so no lamp ever pops in or out on screen.
  const SECTORS = 8, IRON = '#2b2a30', sectors = [];
  const bloomMat = lampBloomMaterial();
  // The glass itself emits on all four sides.
  const glassMat = new THREE.MeshLambertMaterial({ color: '#93652e', emissive: LAMP_AMBER, emissiveIntensity: 0, fog: false });
  // Brighter inside the pane, amber next to the iron frame.
  glassMat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vGlassUv;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlassUv = uv;');
    shader.fragmentShader = 'varying vec2 vGlassUv;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec2 edge = 1.0 - abs(2.0 * vGlassUv - 1.0);
        float core = smoothstep(0.0, 0.62, edge.x) * (0.8 + 0.2 * edge.y);
        totalEmissiveRadiance *= mix(vec3(1.0, 1.0, 0.94), vec3(1.3, 1.6, 2.45), core);
      `);
  };
  for (let k = 0; k < SECTORS; k++) {
    const v = new Vox(), panes = [], blooms = [];
    for (let j = k * PAIRS / SECTORS; j < (k + 1) * PAIRS / SECTORS; j++) for (const s of [-1, 1]) {
      const x = s * (road + 1), z = -(j + .5) * rim / PAIRS;
      v.box(x, 0, z, .3, .5, .3, IRON, 0).box(x, .5, z, .16, 3.7, .16, IRON, 0).box(x, 4.2, z, .5, .1, .5, IRON, 0); // foot, post, tray
      v.box(x, 4.8, z, .58, .1, .58, IRON, 0).box(x, 4.9, z, .22, .16, .22, IRON, 0); // roof, knob
      panes.push(new THREE.BoxGeometry(.34, .5, .34).translate(x, 4.55, z));
      blooms.push(new THREE.PlaneGeometry(1.7, 1.74).translate(x, 4.55, z));
    }
    const posts = v.mesh(), glass = new THREE.Mesh(wrap(mergeGeometries(panes)), glassMat), g = new THREE.Group();
    bakeLaneLampLight(posts.geometry, road, rim);
    wrap(posts.geometry);
    posts.material = landMat;
    posts.castShadow = posts.receiveShadow = false;
    g.add(posts, glass, new THREE.Mesh(wrap(mergeGeometries(blooms)), bloomMat));
    g.visible = false;
    drum.add(g);
    sectors.push(g);
  }
  // whether a sector is wholly out of sight now, by its angle round the drum: past where a lamp's top clears the horizon, with a margin, and not yet come round behind the camera
  const hidden = (k, turn) => { const a = ((k * 2 * Math.PI / SECTORS - turn) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); return a > .76 && a + 2 * Math.PI / SECTORS < 2 * Math.PI - .3; };
  const on = sectors.map(() => false); // each sector's lamps standing or not: it changes only out of sight

  return (strength, snap) => {
    const angle = PAIRS * drum.rotation.x;
    glassMat.emissiveIntensity = strength;
    setLaneGlow(bloomMat, strength);
    phase.value.set(Math.cos(angle), -Math.sin(angle), strength);
    const want = strength > .02;
    for (let k = 0; k < SECTORS; k++) {
      const out = hidden(k, drum.rotation.x);
      if (on[k] !== want && (snap || out)) on[k] = want;
      sectors[k].visible = on[k] && !out; // and nothing is drawn of a sector behind the drum
    }
  };
}
