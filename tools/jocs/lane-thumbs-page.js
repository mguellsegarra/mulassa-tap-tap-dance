// The page side of lane-thumbs.mjs: each kind of the collection (found.js ALL) built as the road builds it (figures.js BUILD),
// framed alone three-quarters from the front, drawn to a 192 px WebP in colour and as a slate silhouette (it reads on the sheet's dark tile). → window.thumbs
import * as THREE from 'three';
import { BUILD } from '../../src/jocs/games/lane/figures.js';
import { ALL } from '../../src/jocs/games/lane/found.js';

const PX = 192, renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(PX, PX);
renderer.setPixelRatio(1);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .05, 100);
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6a6058, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(3, 6, 5);
scene.add(sun);
const dark = new THREE.MeshBasicMaterial({ color: 0x4b515e });
const out = {};
for (const kind of ALL) {
  const v = BUILD[kind]();
  v.tick?.(.3);
  scene.add(v.g);
  const box = new THREE.Box3().setFromObject(v.g), c = box.getCenter(new THREE.Vector3()), r = box.getBoundingSphere(new THREE.Sphere()).radius;
  const flat = box.max.y - box.min.y < .5, dir = new THREE.Vector3(.45, flat ? 1.1 : .25, 1).normalize(); // a bump from above, a figure from the front
  camera.position.copy(c).addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(15)) * 1.02);
  camera.lookAt(c);
  out[kind] = {};
  for (const [name, mat] of [['color', null], ['sil', dark]]) {
    scene.overrideMaterial = mat;
    renderer.render(scene, camera);
    out[kind][name] = renderer.domElement.toDataURL('image/webp', .9);
  }
  scene.overrideMaterial = null;
  scene.remove(v.g);
}
window.thumbs = out;
