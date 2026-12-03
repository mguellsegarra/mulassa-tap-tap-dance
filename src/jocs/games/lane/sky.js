import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { laneQuad, laneDisc, laneTint, laneWash, laneGlowMat } from './lights.js';

export const SKY_ROWS = [-260, -78, -30, 40, 150, 260], SKY_STOPS = [0, 0, 1, 2, 3, 3], SKY_Z = -228;

export function createLaneSky(scene, sun, palette, random) {
  // the sky: a strip of colour behind everything, horizon to top (flat by day: the same blue in every row)
  const skyGeo = new THREE.BufferGeometry(), sp = [], si = [];
  for (const y of SKY_ROWS) sp.push(-460, y, 0, 460, y, 0);
  for (let i = 0; i < SKY_ROWS.length - 1; i++) { const a = i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  skyGeo.setIndex(si);
  skyGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  // The six rows sample four uniform colours. Geometry stays on the GPU for the whole run.
  const stops = SKY_STOPS.flatMap(i => [i, i]);
  skyGeo.setAttribute('stopIndex', new THREE.Float32BufferAttribute(stops, 1));
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: { palette: { value: palette.sky } },
    vertexShader: `attribute float stopIndex;
      uniform vec3 palette[4];
      varying vec3 skyColour;
      void main() {
        skyColour = palette[int(stopIndex)];
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 skyColour;
      void main() {
        gl_FragColor = vec4(skyColour, 1.);
        #include <colorspace_fragment>
      }`,
    depthWrite: false, depthTest: false,
  });
  const sky = new THREE.Mesh(skyGeo, skyMaterial);
  sky.position.z = SKY_Z;
  sky.renderOrder = -10; // first: everything else is drawn over it
  sky.frustumCulled = false;

  // stars: two layers of small diamonds that breathe out of step
  const starLayer = seed => {
    const rr = random(seed), parts = [];
    for (let i = 0; i < 90; i++) {
      const x = (rr() - .5) * 560, y = -40 + rr() ** 1.5 * 190, s = .55 + rr() * .8, b = (.45 + rr() * .55) * Math.min(1, (y + 50) / 60);
      const g = laneQuad(0, 0, 0, s, s, ['#ffffff', '#dfe8ff', '#fff1d0'][Math.floor(rr() * 3)], b);
      g.rotateZ(Math.PI / 4).translate(x, y, 0);
      parts.push(g);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), laneGlowMat());
    m.position.z = -224;
    m.frustumCulled = false;
    return m;
  };
  const stars = [starLayer(31), starLayer(77)];

  // the moon, full: a pale disc with three seas
  const moonParts = [laneTint(laneDisc(8.5, 40), '#fdf6dc')];
  for (const [x, y, s] of [[-2.6, 2.2, 2.1], [2.4, -.6, 1.5], [-.6, -3.4, 1.2]]) moonParts.push(laneTint(laneDisc(s, 18), '#e2d9bb').translate(x, y, .05));
  const moonMat = laneGlowMat(0, THREE.NormalBlending), moon = new THREE.Mesh(mergeGeometries(moonParts), moonMat);
  // the sun's glow at the horizon, behind its disc
  const sunHaloMat = laneGlowMat(1), sunHalo = new THREE.Mesh(laneWash(400, 180, '#ffffff', .65), sunHaloMat);
  scene.add(sky, ...stars, moon, sunHalo);

  return (L, t) => {
    sun.position.x = L.sun[0]; sun.position.y = L.sun[1];
    sun.scale.setScalar(L.sunK);
    sun.material.color.copy(L.sunColor);
    sun.visible = L.sun[1] > -80;
    sunHalo.position.set(L.sun[0], Math.max(L.sun[1], -62), sun.position.z - 2); // its glow stays on the horizon a while after it
    sunHaloMat.color.copy(L.sunGlow);
    sunHaloMat.visible = L.sunGlow.r + L.sunGlow.g + L.sunGlow.b > .01;
    moon.position.set(L.moon[0], L.moon[1], -212);
    moonMat.opacity = L.moonO; moonMat.visible = L.moonO > .01;
    stars.forEach((s, i) => { s.material.opacity = L.stars * (.8 + .2 * Math.sin(t * (1.3 + i * .9) + i * 2)); s.material.visible = L.stars > .01; });
  };
}
