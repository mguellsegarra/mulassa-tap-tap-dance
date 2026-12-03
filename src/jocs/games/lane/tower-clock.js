// The campanar's clock: a white dial in a warm stone ring on the +z face of the shaft, lit the same all day (unlit material, so
// the flood and the night never dim it), dark markers and hands. setTime takes minutes since civil midnight (the sky's time).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { laneDisc, laneQuad, laneTint } from './lights.js';

const FACE = 4.5, Y = 32.25, R = 1.8; // SHAFT / 2 (campanar.js), the dial's height, its radius

export function addLaneClock(group) {
  const dark = '#241d1a', mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = (geometry, z) => {
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(0, Y, FACE + z);
    group.add(m);
    return m;
  };
  const dial = [
    laneTint(laneDisc(R + .45, 32), '#b79c76'),
    laneTint(laneDisc(R + .12, 32), '#8f7656').translate(0, 0, .03),
    laneTint(laneDisc(R, 32), '#fbf8ef').translate(0, 0, .07),
  ];
  for (let k = 0; k < 12; k++) {
    const big = k % 3 === 0;
    dial.push(laneQuad(0, R - (big ? .42 : .3), .11, big ? .28 : .2, big ? .64 : .4, dark).rotateZ(-k * Math.PI / 6));
  }
  mesh(mergeGeometries(dial), .35);
  const hand = (width, length, z) => mesh(laneQuad(0, length / 2 - .2, 0, width, length, dark), z);
  const hour = hand(.3, R * .56 + .2, .5), minute = hand(.2, R * .86 + .2, .54);
  return minutes => {
    const m = ((minutes % 1440) + 1440) % 1440;
    hour.rotation.z = -m / 720 * 2 * Math.PI;
    minute.rotation.z = -(m % 60) / 60 * 2 * Math.PI;
  };
}
