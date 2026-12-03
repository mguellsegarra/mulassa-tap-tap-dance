import * as THREE from 'three';

// The felt as the home shows it, blurred and darker (the cover over it is see-through: home and game share one background)
// A lamp over the table, in screen space: the middle lighter, fading to the page's own colour at the top and bottom edges
// (the boot screen and Safari's bars, theme-color #042519, meet the same green); uRes is the drawing buffer (draw())
const LAMP = { IN: '2.1', R: '0.95', Y: '2.0' };
function soft(m) {
  m.userData.res = new THREE.Vector2(1, 1);
  m.onBeforeCompile = shader => {
    shader.uniforms.uRes = { value: m.userData.res };
    shader.fragmentShader = 'uniform vec2 uRes;\n' + shader.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
      diffuseColor *= texture2D(map, vMapUv, 3.0);
      vec2 lampP = (gl_FragCoord.xy / uRes - 0.5) * vec2(uRes.x / uRes.y, ${LAMP.Y});
      diffuseColor.rgb *= mix(${LAMP.IN}, 1.0, smoothstep(0.0, ${LAMP.R}, length(lampP)));
    #endif`);
  };
  return m;
}

async function floorTexture(renderer) {
  const image = new Image();
  image.src = '/jocs/memory/cards/table.jpg';
  try { await image.decode(); } catch { return null; } // the table can still be drawn without its felt
  const t = new THREE.Texture(image); t.needsUpdate = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

export async function createTable(renderer, thickness) {
  const felt = await floorTexture(renderer);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), soft(new THREE.MeshLambertMaterial({ map: felt, color: '#80cfd1' })));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -thickness / 2 - .01; floor.receiveShadow = true;
  return floor;
}
