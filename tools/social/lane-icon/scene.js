// Capture-only stage for the home-screen icon. All geometry, poses and night light come from Lane;
// only the camera is placed here. ?shot=tower|run|head, square viewport. Served with ?m0=1000 (mid-night).
import * as THREE from 'three';
import { createWorld, onDrum } from '../../../src/jocs/games/lane/world.js';
import { createMulassa } from '../../../src/jocs/games/lane/figures.js';
import { shadow } from '../../../src/jocs/games/lane/road.js';
import { PLAYER_AT } from '../../../src/jocs/games/lane/rules.js';

const q = new URLSearchParams(location.search), shot = q.get('shot') || 'tower';
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const world = await createWorld(scene, renderer);
world.near(0, 0, 0);
const tower = scene.children.find(o => o.userData.campanar) ?? scene.children.find(o => o.isGroup && o.position.z < -90);
const runner = createMulassa();
runner.tick(0, 0, 0, 0);
onDrum(runner.g, 0, PLAYER_AT);
runner.g.add(shadow(.6, 1.1));
if (shot !== 'tower') scene.add(runner.g);
if (q.has('yaw')) runner.g.rotation.y = num('yaw', 0);
// camera: position (x,y,z), look target (lx,ly,lz), fov; defaults per shot
const D = {
  tower: [0, -6, 20, 0, -3, -122, 40],
  run: [0, 2.2, 6.5, 0, .8, -40, 30],
  head: [-1.2, 1.5, -5, 0, 1.6, 0, 40],
}[shot];
const camera = new THREE.PerspectiveCamera(num('fov', D[6]), innerWidth / innerHeight, .1, 400);
camera.position.set(num('x', D[0]), num('y', D[1]), num('z', D[2]));
camera.lookAt(num('lx', D[3]), num('ly', D[4]), num('lz', D[5]));
renderer.render(scene, camera);
const box = new THREE.Box3().setFromObject(runner.g);
window.ready = { min: box.min.toArray().map(v => +v.toFixed(2)), max: box.max.toArray().map(v => +v.toFixed(2)) };
