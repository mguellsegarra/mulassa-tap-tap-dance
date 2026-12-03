// Kid-friendly crash feedback for Mulassa Lane: cartoon dust puffs + festive confetti at the impact point.
// Zero red hues, zero per-frame allocations, pre-warmed at boot; under prefers-reduced-motion, a soft cream fade only.
import * as THREE from 'three';

export const CRASH_CREAM = '#fff5d8';
export const CRASH_CONFETTI = ['#ffd23f', '#ff8a3d', '#4db8ff', '#6ec85b', '#fff3d6', '#b98cff'];
export const CRASH_DUST = ['#fff8e6', '#f5e2c0', '#e8cfa6'];

const crashReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function crashPrng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// Compositor-only soft cream fade on #flash (used only under prefers-reduced-motion; hidden immediately when done).
function createCrashFade(el) {
  let anim = null, timer = 0;
  const clear = () => {
    if (anim) { anim.cancel(); anim = null; }
    if (timer) { clearTimeout(timer); timer = 0; }
    if (el) el.hidden = true;
  };
  const trigger = () => {
    clear();
    if (!el) return;
    el.hidden = false;
    if (typeof el.animate === 'function') {
      anim = el.animate(
        [{ opacity: 0 }, { opacity: .34, offset: .22 }, { opacity: .29, offset: .42 }, { opacity: 0 }],
        { duration: 440, easing: 'ease-out', fill: 'none' },
      );
      anim.onfinish = () => { anim = null; el.hidden = true; };
    } else {
      timer = setTimeout(() => { timer = 0; el.hidden = true; }, 440);
    }
  };
  return { trigger, clear };
}

export function createCrashFx({ scene, camera, player, flashEl, camBase, isReduced = crashReducedMotion }) {
  const DUST_N = 14, CONF_N = 40;
  const root = new THREE.Group();
  const dustGeo = new THREE.IcosahedronGeometry(.23, 1);
  const dustMat = new THREE.MeshLambertMaterial();
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, DUST_N);
  dustMesh.frustumCulled = false;
  dustMesh.castShadow = dustMesh.receiveShadow = false;

  const confGeo = new THREE.BoxGeometry(.28, .045, .19);
  const confMat = new THREE.MeshBasicMaterial();
  const confMesh = new THREE.InstancedMesh(confGeo, confMat, CONF_N);
  confMesh.frustumCulled = false;
  confMesh.castShadow = confMesh.receiveShadow = false;

  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const rand = crashPrng(20261202);
  const dustData = Array.from({ length: DUST_N }, (_, i) => {
    const a = (i / DUST_N) * Math.PI * 2 + (rand() - .5) * .32;
    const spd = 2.8 + rand() * 3.0;
    dustMesh.setColorAt(i, col.set(CRASH_DUST[i % CRASH_DUST.length]));
    return { vx: Math.cos(a) * spd, vy: .9 + rand() * 2.3, vz: Math.sin(a) * spd * .7, s: .72 + rand() * .52, life: .48 + rand() * .24, r0: rand() * 6 };
  });
  dustMesh.instanceColor.needsUpdate = true;

  const confData = Array.from({ length: CONF_N }, (_, i) => {
    const a = (i / CONF_N) * Math.PI * 2 + (rand() - .5) * .3;
    const spd = 2.8 + rand() * 5.2;
    confMesh.setColorAt(i, col.set(CRASH_CONFETTI[i % CRASH_CONFETTI.length]));
    return {
      vx: Math.cos(a) * spd, vy: 4.8 + rand() * 5.6, vz: Math.sin(a) * spd * .75,
      rx: (rand() - .5) * 14, ry: (rand() - .5) * 14, rz: (rand() - .5) * 12,
      s: .85 + rand() * .65, life: .78 + rand() * .42, g: 10.5 + rand() * 3.5,
    };
  });
  confMesh.instanceColor.needsUpdate = true;

  root.add(dustMesh, confMesh);
  root.visible = false;
  scene.add(root);

  const fade = createCrashFade(flashEl);
  let ox = 0, oy = 1.05, oz = 0, rm = false;

  function place(t) {
    const dampD = (1 - Math.exp(-3.2 * t)) / 3.2;
    const dampC = (1 - Math.exp(-1.45 * t)) / 1.45;
    let alive = false;
    for (let i = 0; i < DUST_N; i++) {
      const p = dustData[i];
      if (t < p.life) {
        const k = t / p.life;
        const grow = t < .12 ? .35 + (t / .12) * .95 : 1.3 * Math.max(0, 1 - (k - .2) / .8);
        dummy.position.set(ox + p.vx * dampD, Math.max(.22, oy + p.vy * dampD), oz + p.vz * dampD);
        dummy.rotation.set(p.r0 + t * 1.4, p.r0 + t * 1.1, 0);
        dummy.scale.setScalar(Math.max(.001, p.s * grow));
        alive = true;
      } else {
        dummy.position.set(0, -40, 0);
        dummy.scale.setScalar(.001);
      }
      dummy.updateMatrix();
      dustMesh.setMatrixAt(i, dummy.matrix);
    }
    dustMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < CONF_N; i++) {
      const p = confData[i];
      if (t < p.life) {
        const pop = Math.min(1, t / .05);
        const fadeOut = t > p.life - .24 ? Math.max(0, (p.life - t) / .24) : 1;
        const y = Math.max(.08, oy + .25 + p.vy * dampC - .5 * p.g * t * t);
        dummy.position.set(ox + p.vx * dampC, y, oz + p.vz * dampC);
        dummy.rotation.set(p.rx * t, p.ry * t, p.rz * t);
        dummy.scale.setScalar(Math.max(.001, p.s * pop * fadeOut));
        alive = true;
      } else {
        dummy.position.set(0, -40, 0);
        dummy.scale.setScalar(.001);
      }
      dummy.updateMatrix();
      confMesh.setMatrixAt(i, dummy.matrix);
    }
    confMesh.instanceMatrix.needsUpdate = true;
    return alive;
  }

  return {
    get active() { return root.visible; },
    warm(on) {
      root.visible = on;
      if (on) { ox = 0; oy = 1.05; oz = .5; place(.12); }
    },
    clear() {
      fade.clear();
      root.visible = false;
      rm = false;
    },
    trigger() {
      rm = isReduced();
      if (rm) {
        root.visible = false;
        fade.trigger();
        return;
      }
      fade.clear();
      ox = player.position.x;
      oy = 1.05;
      oz = player.position.z - .72;
      root.visible = true;
      place(.01);
    },
    tick(t, over = false) {
      if (rm) {
        if (!over && camera && camBase) camera.position.copy(camBase);
        return;
      }
      if (root.visible && !place(t)) root.visible = false;
      if (over || !camera || !camBase) return;
      const amp = .18 * Math.max(0, 1 - t / .34);
      camera.position.set(camBase.x + Math.sin(t * 42) * amp, camBase.y + Math.sin(t * 54 + 1) * amp * .65, camBase.z);
    },
  };
}
