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

// the Mulassa stands between the camera and what she hit: she fades out of the end's shot (owner, 1 Dec 2026). Her meshes
// swap to see-through copies of their materials while she goes (the voxel material is shared with the road's figures) and get
// their own back for the next run. → fade(a): 1 seen as always, 0 gone
export function fader(g) {
  const meshes = [], see = new Map();
  g.traverse(o => { if (o.isMesh) meshes.push([o, o.material]); });
  return a => {
    g.visible = a > 0;
    for (const [o, own] of meshes) {
      if (!see.has(own)) see.set(own, Object.assign(own.clone(), { transparent: true }));
      o.material = a >= 1 ? own : see.get(own);
      o.material.opacity = a >= 1 ? own.opacity : own.opacity * a;
    }
  };
}
