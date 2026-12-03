import * as THREE from 'three';
// A filled disc facing the camera, with the same attributes as the adjoining panes.
export function laneDisc(radius, segments = 28) {
  const pos = [], col = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2 * Math.PI / segments, b = (i + 1) * 2 * Math.PI / segments;
    pos.push(0, 0, 0, radius * Math.cos(a), radius * Math.sin(a), 0, radius * Math.cos(b), radius * Math.sin(b), 0);
    col.push(1, 1, 1, 1, 1, 1, 1, 1, 1);
  }
  return laneLightGeo(pos, col);
}
function laneLightGeo(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// Opacity fades in screen space. Fading the RGB of an additive mesh instead leaves a rim after sRGB conversion.
export function laneWash(width, height, colour, strength) {
  const geo = new THREE.PlaneGeometry(width, height, 16, 16);
  const pos = geo.attributes.position, rgb = new THREE.Color(colour), rgba = [];
  for (let i = 0; i < pos.count; i++) {
    const x = 2 * pos.getX(i) / width, y = 2 * pos.getY(i) / height;
    const feather = (1 - x * x) * (1 - y * y);
    rgba.push(rgb.r, rgb.g, rgb.b, strength * feather ** 6);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  return geo;
}
// a flat quad facing +z, its colour in every corner
export function laneQuad(x, y, z, w, h, color, b = 1) {
  const c = new THREE.Color(color).multiplyScalar(b), pos = [], col = [];
  for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(x + dx * w / 2, y + dy * h / 2, z); col.push(c.r, c.g, c.b); }
  return laneLightGeo(pos, col);
}
export function laneTint(geometry, color, brightness = 1) {
  const tint = new THREE.Color(color).multiplyScalar(brightness), colors = geometry.attributes.color;
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, colors.getX(i) * tint.r, colors.getY(i) * tint.g, colors.getZ(i) * tint.b);
  return geometry;
}
// One program for every light: unlit, vertex colours, see-through. Additive unless `blend` says otherwise (the moon).
// One-sided: three.js draws a see-through double-sided mesh twice (back, then front) with a program for each.
export const laneGlowMat = (opacity = 0, blending = THREE.AdditiveBlending) => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, blending, depthWrite: false, fog: false });

export function setLaneGlow(material, strength) {
  material.opacity = strength;
  material.visible = strength > .001;
}
