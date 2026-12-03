// Capture-only stage. All geometry and poses come from Lane.
import * as THREE from 'three';
import { createWorld, onDrum } from '../../../src/jocs/games/lane/world.js';
import { createMulassa, createBou } from '../../../src/jocs/games/lane/figures.js';
import { shadow } from '../../../src/jocs/games/lane/road.js';
import { PLAYER_AT } from '../../../src/jocs/games/lane/rules.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const world = await createWorld(scene, renderer);
const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, .1, 260);
const shot = new URLSearchParams(location.search).get('shot') || 'reel';
const square = shot === 'square', hero = shot === 'hero', reel = shot === 'reel';
camera.fov = reel ? 39 : square ? 28 : shot === 'card' ? 37 : 24;
camera.position.set(square ? .1 : .7, reel ? 2.8 : 1.6, 13);
camera.lookAt(0, reel ? 4.7 : 1.85, -10);
if (square || shot === 'wide') camera.setViewOffset(innerWidth, innerHeight, 0, -innerHeight * .045, innerWidth, innerHeight);
if (hero) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * .18, 0, innerWidth, innerHeight);
camera.updateProjectionMatrix();
if (!reel) {
  const sep = square || shot === 'card' ? 1.3 : 1.45;
  for (const [i, runner] of [createMulassa(), createBou()].entries()) {
    runner.tick(0, 0, 0, 0);
    onDrum(runner.g, i ? sep : -sep, PLAYER_AT + (i ? 2.4 : 0));
    runner.g.rotation.y = Math.PI;
    runner.g.add(shadow(.6, 1.1));
    scene.add(runner.g);
  }
}
world.fitTown(shot === 'wide' || square ? 16 : hero ? 10 : 0, 1);
if (hero) world.advance(26, 0);
const native = !!world.resetTime;
const cycleModule = '/src/jocs/games/lane/daycycle.js';
const loop = native ? (await import(/* @vite-ignore */ cycleModule)).LANE_LOOP : 2000;
// The previous world has no solar clock. Only its recording page supplies this rehearsal light.
const sky = scene.background.clone(), fog = scene.fog.color.clone();
const hemi = scene.children.find(o => o.isHemisphereLight);
const sun = scene.children.find(o => o.isDirectionalLight);
const disc = scene.children.find(o => o.geometry?.type === 'CircleGeometry');
const tower = scene.children.find(o => o.userData.campanar)?.userData.campanar;
if (!native) tower.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
const duration = 10;
function seek(t) {
  const phase = reel ? t / duration : .89;
  // Far into the run the tower is stationary. Adding whole laps preserves the solar phase.
  world.near(native ? (phase + 20) * loop : 0, 0, 0);
  if (!native) {
    const night = .5 - .5 * Math.cos(phase * 2 * Math.PI);
    const gold = Math.sin(phase * 2 * Math.PI) ** 6;
    scene.background.copy(sky).lerp(new THREE.Color(0xffad73), gold).lerp(new THREE.Color(0x102343), night ** 2);
    scene.fog.color.copy(fog).lerp(scene.background, .9);
    hemi.intensity = Math.PI * (1.15 - night * 1.04);
    sun.intensity = Math.PI * (.55 - night * .51);
    sun.color.set(0xfff0d4).lerp(new THREE.Color(0xffa05a), gold);
    disc.position.y = 30 - 85 * night;
    disc.updateMatrix();
    tower.traverse(o => { if (o.isMesh) o.material.emissive.set(0xffc777).multiplyScalar(night * .64); });
  }
  renderer.render(scene, camera);
}
seek(0);
window.storyTimeline = { ready: true, duration, seek, native };
