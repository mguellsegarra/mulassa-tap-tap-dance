// Composition root of Mulassa Lane: the scene, the run, the input and the page's covers.
// The rules are rules.js, the drum world.js, the figures figures.js, the sounds sound.js; the page's shell is Plassa's.
// The camera, the feel of a lane change and the hit follow playus's Lane Rush (see rules.js).
import * as THREE from 'three';
import { createWorld, onDrum } from './world.js';
import { NAMES, LAND_S, createRunners } from './figures.js';
import { createRoad, shadow } from './road.js';
import { framing, easeTo, fader } from './culprit.js';
import { showCredits } from './credits.js';
import { setupFoundSheet } from './found-sheet.js';
import { LANES, PLAYER_AT } from './rules.js';
import { createRun, TICKS_PER_S } from './run.js';
import { setupAccount, settings, RANKING } from './account.js';
import { SFX, music, unlock, wake, audioPage, watchAudio } from './sound.js';
import { t, applyWords } from './i18n.js';
import { deviceBest } from '#plassa/best.js';
import { setupOrientation } from '#plassa/orientation.js';
import { onNativeBack, onAppInactive, exitGame, CAP_APP } from '#plassa/native.js';
import { onPageLeave } from '#plassa/page-leave.js';
import { onEveryGesture } from '#plassa/gesture.js';
import { guardGpu, rendererOrCard } from '#plassa/gpu-guard.js';
import { lostGpu, pixelRatio, LOW, GL_NAME } from '#plassa/quality.js';
import { errors } from '#plassa/errors.js';
import { watchUpdates } from '#plassa/update-watch.js';
import { stopDoubleTapZoom } from '#plassa/double-tap.js';
import { bootLines } from '#plassa/boot-lines.js';
import { haptic } from '#plassa/haptics.js';
import { setUiSound, soundOnPress } from '#plassa/ui-sound.js';
import { waitForTap } from '#plassa/tap-start.js';
import { setupSheetKeys } from '#plassa/sheet-keys.js';
import { closeOnBackdrop } from '#plassa/backdrop.js';
import '#plassa/focus.js';

// dev: ?autoplay runs by herself (autoplay.js), loaded only then
const bot = import.meta.env.DEV && new URLSearchParams(location.search).has('autoplay') ? await import('./autoplay.js') : null;

const $ = id => document.getElementById(id);
window.__gameBootWords = { title: t('fail.title'), text: t('fail.text'), retry: t('fail.retry'), webglTitle: t('fail.webglTitle'), webglText: t('fail.webglText') };
const lines = bootLines($('boot-line'));
const canvas = $('game');
const renderer = rendererOrCard(() => new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance', logarithmicDepthBuffer: true }));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(66, 1, .1, 260);
const CAM = new THREE.Vector3(0, 5.2, 8.8), CRASH_S = 1.2; // the crash's cartoon plays out (figures.js crash)
camera.position.copy(CAM);
camera.lookAt(0, 1.1, -10);
const world = createWorld(scene), mula = createRunners(); // the Mulassa or the Bou, turn by turn (figures.js)
const player = new THREE.Group();
player.add(mula.g, shadow(.6, 1.1));
onDrum(player, 0, PLAYER_AT);
const fadeMula = fader(player);
scene.add(player);
const best = deviceBest('jocs.lane.best');
// the public board and ⚙ (account.js); played elsewhere, this device's best follows the board's. The dev bot's runs never go.
const rankingUI = setupAccount({ t, raiseBest: n => best.raiseBest(n) });
const road = createRoad(scene); // what stands on the road (road.js)
const foundUI = setupFoundSheet({ name: k => NAMES[k] ?? t(`figure.${k}`), t }); // the Àlbum de topades: what she has crashed into

// menu: the road stands still behind the home · run · crashed: the hit plays out · over: the end sheet · paused
let jolt = 0; // the camera's jolt over a speed bump, 1 → 0
let culprit = null, shot = null; // what she hit, and the end's camera on it (culprit.js)
let mode = 'menu', run = null, played = 0, clock = 0, crashed = 0, last = 0, baseFov = 66, trot = 0, shownM = -1;

function fit() {
  const w = innerWidth, h = innerHeight, aspect = w / h;
  renderer.setPixelRatio(pixelRatio(w, h));
  renderer.setSize(w, h, false);
  camera.aspect = aspect;
  baseFov = aspect < .62 ? 68 : aspect < .9 ? 60 : 52;
  if (aspect < .9) world.fitTown(10, 1.1); else world.fitTown(16, 1); // only the roofs over the horizon; the campanar under the metres (world.js)
  if (mode !== 'run') camera.fov = baseFov;
  camera.updateProjectionMatrix();
}
addEventListener('resize', fit);
fit();

function start() {
  wake(); // inside the tap: the run's sounds may start at once
  music.start();
  road.clear();
  run = createRun({ seed: crypto.getRandomValues(new Uint32Array(1))[0], on: happened });
  crashed = 0;
  player.position.x = 0;
  aimHome();
  for (const id of ['menu', 'end-menu', 'pause-menu']) $(id).hidden = true;
  $('hud').hidden = false;
  hud();
  mode = 'run';
}
function hud() {
  const m = run.metres;
  if (m !== shownM) $('dist-n').textContent = shownM = m;
}
// what the run says as its clock goes (run.js): a thing comes or goes, she hits one or goes over a bump, or time is up
function happened(e) {
  if (e.type === 'spawn') road.show(e.thing);
  else if (e.type === 'gone') road.drop(e.thing);
  else if (e.type === 'hit') crash(e.thing);
  else if (e.type === 'bump') { mula.switched(0); SFX.bump(e.thing.kind); haptic('tap'); jolt = 1; } // over a speed bump or a cover: a hop and a jolt
  else if (e.type === 'time') finish();
}
function crash(thing) {
  mode = 'crashed';
  culprit = thing;
  crashed = 0;
  SFX.crash(LAND_S, mula.voice);
  music.crash();
  haptic('miss');
  $('flash').classList.toggle('found', !bot && foundUI.crashed(thing.kind)); // a first one lights it gold
  $('flash').classList.add('on');
  setTimeout(() => $('flash').classList.remove('on'), 260);
}
function finish() {
  mode = 'over';
  music.stop(); // time's up; after a hit it has already broken off
  const m = run.metres, raised = best.raiseBest(m), hit = culprit && road.get(culprit);
  $('end-menu').classList.toggle('shot', !!hit);
  foundUI.endHead(hit && culprit.kind); // what she hit, «Has xocat contra» (or a first's line) over its name, as Pop's culprit
  $('end-score').textContent = t('end.metres', { m });
  $('end-sub').textContent = raised ? t('end.newRecord') : t('end.best', { m: best.best() });
  $('end-sub').classList.toggle('record', raised);
  $('hud').hidden = true;
  rankingUI.endScreen();
  $('end-menu').hidden = false;
  // time's up: no culprit, the road as it was; a hit: the camera on it, in the room the sheet leaves above it
  shot = hit ? framing(hit.g, camera, Math.max(.3, $('end-menu').querySelector('.sheet').getBoundingClientRect().top / innerHeight)) : null;
  if (!shot) camera.position.copy(CAM);
  if (RANKING && !bot && m > 0) rankingUI.publish(run);
  $('again').focus({ focusVisible: false });
}
function pause() {
  if (mode !== 'run') return;
  mode = 'paused';
  music.pause();
  $('pause-menu').hidden = false;
}
function resume() { if (mode !== 'paused') return; wake(); music.resume(); $('pause-menu').hidden = true; mode = 'run'; }
// the play camera, behind her, looking up the road (after an end that looked at what she hit); who has run gives way to the other
function aimHome() {
  if (played) mula.turn();
  played = 0;
  culprit = shot = null; fadeMula(1); camera.position.copy(CAM); camera.lookAt(0, 1.1, -10);
}
function toMenu() {
  mode = 'menu';
  music.stop();
  aimHome();
  road.clear(); // the home's road is empty
  run = null;
  for (const id of ['end-menu', 'pause-menu', 'hud']) $(id).hidden = true;
  $('menu').hidden = false;
  rankingUI.sync(); // the home's best follows the board's; a run kept with no name goes now if it can
}

function move(dir) {
  if (mode !== 'run' || !run.move(dir)) return;
  mula.switched(dir);
  SFX.lane(dir, mula.voice);
  haptic('tap');
}
// a swipe moves her as soon as it is one (24 px, more across than down); a short tap moves her to its side of the screen
let pointer = null;
canvas.addEventListener('pointerdown', e => { if (mode === 'run') { pointer = { x: e.clientX, y: e.clientY, time: performance.now(), used: false }; canvas.setPointerCapture?.(e.pointerId); } });
canvas.addEventListener('pointermove', e => {
  if (!pointer || pointer.used) return;
  const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
  if (Math.abs(dx) <= 24 || Math.abs(dx) <= Math.abs(dy)) return;
  pointer.used = true;
  move(dx > 0 ? 1 : -1);
});
canvas.addEventListener('pointerup', e => {
  const p = pointer;
  pointer = null;
  if (!p || p.used || performance.now() - p.time > 350) return;
  move(e.clientX < innerWidth / 2 ? -1 : 1);
});
canvas.addEventListener('pointercancel', () => { pointer = null; });
// Escape, or a tap on a cover's backdrop (backdrop.js): a board or a card closes, a run pauses, a pause resumes
const back = () => { if (foundUI.escape() || rankingUI.escape()) return; if (mode === 'paused') resume(); else pause(); };
addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') move(-1);
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') move(1);
  else if (e.key === 'Escape') back();
});
closeOnBackdrop(back);
// Android's back button in the app (plassa/native.js): as Escape, and from the end sheet or the home on to the games menu
onNativeBack(() => {
  if (mode === 'over') toMenu();
  else if (mode === 'menu') exitGame('/jocs/index.html');
  else back();
});
$('play').onclick = start;
$('again').onclick = start;
$('to-menu').onclick = toMenu;
$('quit').onclick = toMenu;
$('resume').onclick = resume;
$('pause').onclick = pause;
// the way back replaces this page (location.replace, docs/jocs/README.md); still a real link for a new tab
$('back').addEventListener('click', e => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  exitGame($('back').href);
});
applyWords();
// not from the games menu (a shared link, a typed address, a reload): the corner's bubble invites to more games
if (!CAP_APP && (!document.referrer.startsWith(`${location.origin}/`) || performance.getEntriesByType('navigation')[0]?.type === 'reload')) {
  $('back').classList.add('more');
  $('back').querySelector('.exit-tip').textContent = t('more');
}
onEveryGesture(unlock);
setUiSound(SFX.ui);
// ♪ on the home: the music's switch, Plassa's (sound.js music)
const showMusic = () => { $('menu-music').setAttribute('aria-pressed', music.on()); $('menu-music').querySelector('.music-off').toggleAttribute('hidden', music.on()); };
$('menu-music').onclick = () => { music.setOn(!music.on()); showMusic(); };
showMusic();
soundOnPress();
setupSheetKeys({ top: () => [...document.querySelectorAll('.cover:not([hidden]):not(#boot), dialog[open]')].pop() ?? null }); // the topmost: a board over the home, a sheet over both
onPageLeave(pause);
onAppInactive(pause);
audioPage({ hearing: () => mode === 'run' || mode === 'crashed', stall: () => mode === 'run' && (pause(), true) });
setupOrientation(pause);
stopDoubleTapZoom();
errors.context(() => ({ game: 'lane', state: mode, gl: GL_NAME }));
guardGpu([canvas], {
  lost: () => { errors.report('webgl-context-lost', { game: 'lane', screen: mode }); lostGpu(); pause(); },
  restored: () => {},
  dead: () => { errors.report('webgl-not-restored', { game: 'lane' }); pause(); window.__gameFail?.(t('lost.title'), t('lost.text'), 'webgl-not-restored'); },
});
// a newer deploy reloads the page, but only on the home or the end sheet
watchUpdates(() => mode === 'menu' || mode === 'over');

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.15, Math.max(0, (now - last) / 1000 || 0));
  last = now;
  watchAudio(now);
  if (mode === 'paused') return;
  clock += dt;
  let speed = 0; // the home's road stands still
  let lift = 0; // the camera's jolt this frame (m)
  if (mode === 'run') {
    const auto = bot?.botMove(run.game, run.lane);
    if (auto) move(auto);
    played += dt;
    run.until(Math.floor(played * TICKS_PER_S)); // its events come through happened()
    speed = run.game.speed;
    music.tick(speed);
    hud();
    const fov = baseFov + Math.min(7, Math.max(0, .11 * (speed - 14))); // the lens opens as she speeds up
    if (Math.abs(camera.fov - fov) > .01) { camera.fov += (fov - camera.fov) * Math.min(1, 3 * dt); camera.updateProjectionMatrix(); }
  }
  if (mode === 'crashed') {
    crashed += dt;
    speed = 0; // the hit stops her dead: nothing on the road slides through her, she bounces back out of it
    mula.crash(crashed);
    const shake = .35 * Math.max(0, 1 - crashed / .45); // a quick wobble that dies out, not a random jitter
    camera.position.set(CAM.x + Math.sin(crashed * 47) * shake, CAM.y + Math.sin(crashed * 61 + 1) * shake * .7, CAM.z);
    if (crashed >= CRASH_S) finish();
  } else if (mode !== 'over') {
    const target = mode === 'run' ? LANES[run.lane] : 0, x = player.position.x;
    player.position.x = mode === 'run' ? run.x : x + (target - x) * Math.min(1, 14 * dt); // in a run, where the run has her
    const phase = mula.tick(clock, dt, speed, target - player.position.x);
    jolt = Math.max(0, jolt - dt / .25);
    camera.position.y = CAM.y + (lift = Math.sin(jolt * Math.PI) * .18);
    if (mode === 'run' && Math.sign(phase) !== Math.sign(trot)) SFX.clop(phase > 0, mula.voice);
    trot = phase;
  } else {
    speed = 0;
    if (shot) { crashed += dt; mula.crash(crashed); easeTo(camera, shot, dt); } // still dizzy, her stars going round
    if (shot) fadeMula(Math.max(0, 1 - (crashed - CRASH_S) / .6)); // out of the way while the camera comes round
  }
  world.advance(speed * dt, dt);
  world.near(run && mode !== 'menu' ? run.game.distance : 0, lift); // the town rides the jolt: no sub-pixel slide on the campanar
  road.place(clock);
  renderer.render(scene, camera);
}

showCredits($('credits'));
renderer.compile(scene, camera); // both runners still in the scene: each one's programs are ready before its first run
mula.turn(0);
requestAnimationFrame(frame);
// ⚙'s sheets load under the boot screen and paint once there (settings.js warm); a chunk that never answers (4 s) is let go,
// and ⚙ loads it again on its tap
const sheetsLoad = settings().catch(() => null);
const sheetsCode = Promise.race([sheetsLoad, new Promise(go => setTimeout(go, 4000, null))]);
await document.fonts.ready;
// the board's best comes with the home, not after it; a slow network waits 1.5 s at most
await Promise.race([rankingUI.sync().catch(() => {}), new Promise(go => setTimeout(go, 1500))]);
await (await sheetsCode)?.warm();
await lines.finished();
requestAnimationFrame(() => {
  document.documentElement.classList.add('ready');
  errors.start();
  // the tap the music needs (tap-start.js), as Pop's: the title big over the road, then it glides to its place on the home
  waitForTap({ label: t('home.tap'), onGo: unlock, into: $('play').parentElement, title: document.querySelector('.lane-title'),
    onIn: () => sheetsLoad.then(m => { if (mode === 'menu') m?.deviceHint(); }) }); // an app's own browser: its tip, over the whole home
  setTimeout(() => { $('boot').hidden = true; }, 400);
});
// dev: __lane.run to read the run from the console
if (import.meta.env.DEV) window.__lane = { get run() { return run?.game; }, get log() { return run?.log; }, get mode() { return mode; }, get lane() { return run?.lane ?? 1; }, start, move };
