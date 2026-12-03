import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT } from '../../../scene/models/voxel.js';

const CLOUD_K = 1.8; // between the sun and the town, so clouds pass behind the campanar
const CLOUD_LIMIT = 62 * CLOUD_K, CLOUD_FADE = 4 * CLOUD_K;
const PLACES = [[-38, 20, -86], [-10, 27, -94], [18, 17, -78], [42, 24, -90], [-58, 15, -80], [58, 13, -76]];

// A soft cloud: round puffs in a row, smooth-shaded, with a flat belly that fades from white to a sky grey. One merged
// geometry with the voxels' attributes (position, normal, colour), so it draws with their material.
function cloud(r, mat) {
  const n = 4 + Math.floor(r() * 3), puffs = [];
  for (let i = 0; i < n; i++) {
    const end = i === 0 || i === n - 1, s = (end ? 2.3 : 3.3) + r() * 1.5;
    const p = new THREE.SphereGeometry(s, 20, 14).deleteAttribute('uv');
    p.scale(1.3, .9, 1).translate((i - (n - 1) / 2) * 3.6, s * .45 + r() * .5, r() * 1.6);
    puffs.push(p);
  }
  const geo = mergeGeometries(puffs), pos = geo.attributes.position, col = [], white = new THREE.Color('#ffffff');
  const belly = new THREE.Color('#d3e3f1'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = Math.max(pos.getY(i), 1); // the belly cut flat
    pos.setY(i, y);
    c.copy(belly).lerp(white, Math.min(1, (y - 1) / 3.5));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = false;
  return m;
}

// Each tile carries one bank of moonlit wisps. Black margins keep the adjacent shapes out of the feathered edges.
function nightCloud(index, material) {
  const geo = new THREE.PlaneGeometry(34, 9);
  const uv = geo.attributes.uv, col = index % 3, row = 1 - Math.floor(index / 3);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / 3, (row + uv.getY(i)) / 2);
  return new THREE.Mesh(geo, material);
}

export function createLaneClouds(scene, r, renderer) {
  const daylight = MAT.clone();
  daylight.fog = false;
  daylight.transparent = true;
  // Upload on load, under the boot cover, rather than at the first blue hour.
  const atlas = new URL('./clouds-night.png', import.meta.url);
  const alphaMap = new THREE.TextureLoader().load(atlas.href, texture => renderer.initTexture(texture));
  const night = new THREE.MeshBasicMaterial({
    alphaMap, transparent: true, depthWrite: false, fog: false,
  });
  const clouds = PLACES.map(([x, y, z], i) => {
    const group = new THREE.Group();
    const day = daylight.clone(), dusk = night.clone();
    group.add(cloud(r, day), nightCloud(i, dusk));
    group.position.set(x * CLOUD_K, 5.2 + (y - 5.2) * CLOUD_K, 8.8 + (z - 8.8) * CLOUD_K);
    group.scale.setScalar(CLOUD_K);
    const drift = (.4 + .5 * r()) * CLOUD_K;
    scene.add(group);
    return { group, day, dusk, drift };
  });
  let nightMix = 0;
  function paint({ group, day, dusk }) {
    // A wide shot can see both ends of the drift. Recycle the bank only across fully faded edges.
    const fade = THREE.MathUtils.smoothstep(CLOUD_LIMIT - Math.abs(group.position.x), 0, CLOUD_FADE);
    day.opacity = (1 - nightMix) * fade;
    dusk.opacity = nightMix * fade;
    day.visible = day.opacity > 0;
    dusk.visible = dusk.opacity > 0;
  }
  for (const bank of clouds) paint(bank);
  return {
    illuminate(palette) {
      // By blue hour the broad underside of the daytime cumulus has faded into the sky.
      nightMix = THREE.MathUtils.smoothstep(palette.stars, 0, .35);
      for (const bank of clouds) {
        bank.day.color.copy(palette.cloud);
        bank.dusk.color.copy(palette.cloud);
        paint(bank);
      }
    },
    advance(dt) {
      for (const bank of clouds) {
        const { group, drift } = bank;
        group.position.x += drift * dt;
        if (group.position.x > CLOUD_LIMIT) group.position.x -= 2 * CLOUD_LIMIT;
        paint(bank);
      }
    },
  };
}
