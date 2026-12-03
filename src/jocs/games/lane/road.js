// What stands on the road in the scene: each thing of the run (rules.js) gets a pooled figure (figures.js BUILD) on a group
// with a blob shadow. Pooling avoids rebuilding BoxGeometry, running solid.js O(N^2) checks and uploading GPU buffers mid-run.
import * as THREE from 'three';
import { bootBudget } from '#plassa/boot.js';
import { BUILD } from './figures.js';
import { midX, KINDS, BUMP_KINDS } from './rules.js';
import { EPICS, createEpics } from './epics.js';
import { onDrum } from './world.js';

import { MAT } from '../../../scene/models/voxel.js';

// the blob shadow: darkest under the feet, gone at its rim (a hard-edged disc read as a lit one at night)
const shadowGeo = new THREE.CircleGeometry(1, 18), shadowMat = new THREE.MeshBasicMaterial({ color: 0x332040, vertexColors: true, transparent: true, opacity: .26, depthWrite: false });
{
  const pos = shadowGeo.attributes.position, rgba = [];
  for (let i = 0; i < pos.count; i++) rgba.push(1, 1, 1, Math.max(0, 1 - pos.getX(i) ** 2 - pos.getY(i) ** 2) ** 1.5);
  shadowGeo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
}
export function shadow(w = .85, l = 1.2) {
  const s = new THREE.Mesh(shadowGeo, shadowMat);
  s.rotation.x = -Math.PI / 2;
  s.scale.set(w, l, 1);
  s.position.y = .03;
  return s;
}

// dev: ?egg=<kind> (one of epics.js EPICS), or ?alcaldessa, shows every Nan as that one
const devQuery = import.meta.env.DEV && new URLSearchParams(location.search);
const ALL_EGG = devQuery && (EPICS.find(e => e.kind === devQuery.get('egg'))?.kind ?? (devQuery.has('alcaldessa') && 'alcaldessa'));

export function createRoad(scene, lanterns) {
  let epic = () => null; // which Nans this run shows as an epic (start)
  const views = new Map(); // a thing of the run → its figure in the scene
  const pool = new Map(); // kind → unused pooled entries { g, tick, phase, kind }

  const lamps = [];
  let last = null;
  function acquire(kind, flat, wide) {
    const free = pool.get(kind);
    if (free?.length) return free.pop();
    const v = BUILD[kind](), g = new THREE.Group(); // the figure keeps its own moves; the group stands on the drum
    g.add(v.g);
    if (!flat) g.add(shadow(wide ? 2.2 : .85, 1.1));
    v.root = new THREE.Group();
    v.root.add(g); // the crash camera measures the figure alone, outside the lantern and its light on the road
    v.g.traverse(o => { if (o.material === MAT) o.material = lanterns.material; });
    v.lamps = (v.lanterns ?? []).map(hand => lanterns.hang(v.root, hand));
    v.g = g;
    v.kind = kind;
    return v;
  }
  function drop(thing) {
    const v = views.get(thing);
    if (!v) return;
    scene.remove(v.root);
    for (const lamp of v.lamps) lamps.splice(lamps.indexOf(lamp), 1);
    views.delete(thing);
    let free = pool.get(v.kind);
    if (!free) pool.set(v.kind, free = []);
    free.push(v);
  }
  return {
    get: thing => views.get(thing),
    drop,
    start(seed) { epic = createEpics(seed); }, // a new run
    clear() {
      for (const thing of views.keys()) drop(thing);
      lanterns.shine(lamps);
      last = null;
    },
    // Pre-build one of each heavy kind plus the epics (different shader: kit.js MAT) under the boot cover so neither
    // geometry construction nor first-use shader compilation happens mid-run.
    async warm(compileAndDraw) {
      const checkpoint = bootBudget();
      const temp = [];
      for (const kind of Object.keys(BUILD)) {
        const flat = BUMP_KINDS.includes(kind);
        const wide = kind === 'gegants';
        const v = acquire(kind, flat, wide);
        if (EPICS.some(e => e.kind === kind)) { onDrum(v.root, 0, 12); scene.add(v.root); temp.push(v); }
        else { let free = pool.get(kind); if (!free) pool.set(kind, free = []); free.push(v); }
        await checkpoint();
      }
      const primer = lanterns.primer();
      scene.add(primer);
      try { await compileAndDraw(); } finally { scene.remove(primer); }
      for (const v of temp) {
        scene.remove(v.root);
        let free = pool.get(v.kind);
        if (!free) pool.set(v.kind, free = []);
        free.push(v);
      }
    },
    // `m`: the run's metres as it comes; the view's kind is what she sees (and the end sheet names), the thing's the rules'
    show(thing, m) {
      const v = acquire(KINDS.includes(thing.kind) ? ALL_EGG || epic(m) || thing.kind : thing.kind, thing.flat, thing.wide);
      for (const lamp of v.lamps) {
        lamp.fresh = 2;
        lamp.x = lamp.z = lamp.vx = lamp.vz = 0;
      }
      lamps.push(...v.lamps);
      v.phase = Math.random() * 9;
      onDrum(v.root, midX(thing), thing.d);
      scene.add(v.root);
      views.set(thing, v);
    },
    // each on the drum where the run has it, its own moves going on
    place(clock) {
      const dt = last === null ? 0 : Math.min(.05, Math.max(0, clock - last));
      last = clock;
      for (const [thing, v] of views) {
        onDrum(v.root, midX(thing), thing.d);
        v.tick?.(clock + v.phase, lanterns.strength); // a Nan carries its lantern up only once it is lit (nans.js)
        for (const l of v.lamps) lanterns.follow(l, dt);
      }
      lanterns.shine(lamps);
    },
  };
}
