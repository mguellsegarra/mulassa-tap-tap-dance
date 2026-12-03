// A run that ends on a hit ends on what was hit: the camera eases round to it, standing in the road with the dizzy Mulassa
// before it, above the end sheet (style.css #end-menu.shot).
import * as THREE from 'three';

const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3();
// → where the camera goes and what it looks at, for the figure g: from the road's middle side, so the Mulassa (in its lane)
// stands aside of it; far enough for the figure to fit in the screen's free top (free: the share of its height above the
// end sheet), and tilted down so it stands in the middle of that strip
export function framing(g, camera, free) {
  box.setFromObject(g);
  box.getSize(size);
  box.getCenter(mid);
  const h = size.y, side = mid.x > .1 ? -1 : 1, tan = Math.tan(camera.fov * Math.PI / 360);
  const d = h * 1.3 / (free * 2 * tan) + .5; // the visible height at d is 2·d·tan: the figure takes most of the strip
  return {
    pos: new THREE.Vector3(mid.x + side * d * .3, mid.y + h * .15, mid.z + d),
    look: new THREE.Vector3(mid.x, mid.y - d * (1 - free) * tan, mid.z), // its middle at the strip's middle (NDC y = 1 - free)
  };
}
export function easeTo(camera, shot, dt) {
  camera.position.lerp(shot.pos, 1 - Math.exp(-3 * dt));
  camera.lookAt(shot.look);
}

// Viewport sizing and responsive camera/horizon fit: skips unchanged buffers and defers reallocations during a run (docs/agents/graphics.md).
export function createViewport({ renderer, camera, world, pixelRatio, isRunning, onResize }) {
  let lastW = 0, lastH = 0, lastDpr = 0, needFit = false, baseFov = 66;
  function fit(force = false) {
    if (isRunning() && !force) { needFit = true; return; }
    needFit = false;
    const w = innerWidth, h = innerHeight, aspect = w / h, dpr = pixelRatio(w, h);
    if (force || w !== lastW || h !== lastH || dpr !== lastDpr) {
      lastW = w; lastH = h; lastDpr = dpr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
    }
    camera.aspect = aspect;
    baseFov = aspect < .62 ? 68 : aspect < .9 ? 60 : 52;
    if (aspect < .9) world.fitTown(10, 1.1); else world.fitTown(16, 1); // only the roofs over the horizon; the campanar under the metres
    if (!isRunning()) camera.fov = baseFov;
    camera.updateProjectionMatrix();
    onResize?.();
  }
  addEventListener('resize', () => fit());
  fit(true);
  return { fit, flush: () => { if (needFit) fit(); }, get baseFov() { return baseFov; } };
}

// the Mulassa stands between the camera and what she hit: she fades out of the end's shot (owner, 1 Dec 2026). Her meshes
// swap to see-through copies of their materials while she goes (the voxel material is shared with the road's figures) and get
// their own back for the next run. → fade(a): 1 seen as always, 0 gone
export function fader(g) {
  const meshes = [], see = new Map();
  let last = 1;
  g.traverse(o => {
    if (!o.isMesh) return;
    meshes.push([o, o.material]);
    const own = o.material;
    if (!see.has(own)) see.set(own, Object.assign(own.clone(), {
      transparent: true, onBeforeCompile: own.onBeforeCompile, customProgramCacheKey: own.customProgramCacheKey,
    }));
  });
  return a => {
    const clamped = Math.max(0, Math.min(1, a));
    if (clamped === last) return;
    last = clamped;
    g.visible = clamped > 0;
    for (const [o, own] of meshes) {
      o.material = clamped >= 1 ? own : see.get(own);
      o.material.opacity = clamped >= 1 ? own.opacity : own.opacity * clamped;
    }
  };
}
