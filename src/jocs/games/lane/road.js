// What stands on the road in the scene: each thing of the run (rules.js) gets its figure (figures.js BUILD) on a group with a
// blob shadow; gone, it leaves the scene and its geometry is freed (each figure is built anew, the shadow's is shared).
import * as THREE from 'three';
import { BUILD } from './figures.js';
import { midX, KINDS } from './rules.js';
import { onDrum } from './world.js';

const shadowGeo = new THREE.CircleGeometry(1, 18), shadowMat = new THREE.MeshBasicMaterial({ color: 0x332040, transparent: true, opacity: .17, depthWrite: false });
export function shadow(w = .85, l = 1.2) {
  const s = new THREE.Mesh(shadowGeo, shadowMat);
  s.rotation.x = -Math.PI / 2;
  s.scale.set(w, l, 1);
  s.position.y = .03;
  return s;
}

const ALL_EGG = import.meta.env.DEV && new URLSearchParams(location.search).get('egg'); // dev: ?egg=alcaldessa (any of rules.js EGGS), every Nan is that one

export function createRoad(scene) {
  const views = new Map(); // a thing of the run → its figure in the scene
  function drop(thing) {
    const v = views.get(thing);
    v?.g.traverse(o => { if (o.isMesh && o.geometry !== shadowGeo) o.geometry.dispose(); });
    scene.remove(v?.g);
    views.delete(thing);
  }
  return {
    get: thing => views.get(thing),
    drop,
    clear() { for (const thing of [...views.keys()]) drop(thing); },
    show(thing) {
      if (ALL_EGG && KINDS.includes(thing.kind)) thing.kind = ALL_EGG;
      const v = BUILD[thing.kind](), g = new THREE.Group(); // the figure keeps its own moves; the group stands on the drum
      g.add(v.g);
      if (!thing.flat) g.add(shadow(thing.wide ? 2.2 : .85, 1.1));
      v.g = g;
      v.phase = Math.random() * 9;
      scene.add(g);
      views.set(thing, v);
    },
    // each on the drum where the run has it, its own moves going on
    place(clock) {
      for (const [thing, v] of views) {
        onDrum(v.g, midX(thing), thing.d);
        v.tick?.(clock + v.phase);
      }
    },
  };
}
