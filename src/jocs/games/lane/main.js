// Lane's scene, run, input and covers. The camera, lane changes and hits follow playus's Lane Rush (rules.js).
import * as THREE from 'three';
import { warmScene, yieldBoot } from '#plassa/boot.js';
import { createWorld, onDrum } from './world.js';
import { NAMES, LAND_S, createRunners } from './figures.js';
import { createRoad, shadow } from './road.js';
import { framing, easeTo, fader, createViewport } from './culprit.js';
import { showCredits, creditsSheet } from './credits.js';
import { setupControls, setupExitLink } from './input.js';
import { createLaneChrome } from './chrome.js';
import { createCrashFx } from './crash-fx.js';
import { LANES, PLAYER_AT } from './rules.js';
import { createRun, TICKS_PER_S } from './run.js';
import { setupAccount, RANKING } from './account.js';
import { SFX, music, unlock, wake, audioPage, watchAudio } from './sound.js';
import { t, applyWords } from './i18n.js';
import { deviceBest } from '#plassa/best.js';
import { setupOrientation } from '#plassa/orientation.js';
import { onNativeBack, onAppInactive, exitGame, CAP_APP } from '#plassa/native.js';
import { onPageLeave } from '#plassa/page-leave.js';
import { onEveryGesture } from '#plassa/gesture.js';
import { guardGpu, rendererOrCard } from '#plassa/gpu-guard.js';
import { errors } from '#plassa/errors.js';
import { watchUpdates } from '#plassa/update-watch.js';
import { stopDoubleTapZoom } from '#plassa/double-tap.js';
import { bootLines } from '#plassa/boot-lines.js';
import { haptic } from '#plassa/haptics.js';
import { setUiSound, soundOnPress } from '#plassa/ui-sound.js';
import { prepareHome, rehearseRun, warmRunMaterials } from './home-boot.js';
import { createHomeRoad } from './home-road.js';
import { setupSheetKeys } from '#plassa/sheet-keys.js';
import { closeOnBackdrop } from '#plassa/backdrop.js';
import '#plassa/focus.js';

// dev: ?autoplay runs by herself (autoplay.js), loaded only then
const bot = import.meta.env.DEV && new URLSearchParams(location.search).has('autoplay') ? await import('./autoplay.js') : null;

const $ = id => document.getElementById(id);
window.__gameBootWords = { title: t('fail.title'), text: t('fail.text'), retry: t('fail.retry'), webglTitle: t('fail.webglTitle'), webglText: t('fail.webglText') };
const lines = bootLines($('boot-line'));
const canvas = $('game');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(66, 1, .5, 260);
const CAM = new THREE.Vector3(0, 5.2, 8.8), CRASH_S = 1.2; // the crash's cartoon plays out (figures.js crash)
camera.position.copy(CAM);
camera.lookAt(0, 1.1, -10);
await yieldBoot();
const { lostGpu, pixelRatio, LOW, GL_NAME } = await import('#plassa/quality.js');
await yieldBoot();
const renderer = rendererOrCard(() => new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance' }));
await yieldBoot();
const chrome = createLaneChrome(['pause-menu', 'end-menu', 'board-menu', 'card-menu', 'credits-menu']);
window.__gameBootStep = 'world'; // where a stalled boot stood, for its report (plassa/boot-watchdog.js)
const world = await createWorld(scene, renderer, (p, snap) => chrome.sync(p, camera.fov, snap));
await yieldBoot();
const mula = createRunners(); // the Mulassa or the Bou, turn by turn (figures.js)
const player = new THREE.Group();
player.add(mula.g, shadow(.6, 1.1));
onDrum(player, 0, PLAYER_AT);
mula.g.traverse(o => { if (o.isMesh) o.material = world.lanterns.light(o.material, 'runner'); }); // a lantern she passes warms her side (lanterns.js)
const fadeMula = fader(player);
scene.add(player);
await yieldBoot();
const best = deviceBest('jocs.lane.best');
// the public board and ⚙ (account.js); played elsewhere, this device's best follows the board's. The dev bot's runs never go.
const rankingUI = setupAccount({ t, raiseBest: n => best.raiseBest(n) });
const road = createRoad(scene, world.lanterns); // what stands on the road (road.js)

// menu: the road stands still behind the home · run · crashed: the hit plays out · over: the end sheet · paused
let jolt = 0; // the camera's jolt over a speed bump, 1 → 0
let culprit = null, shot = null; // what she hit, and the end's camera on it (culprit.js)
let mode = 'menu', run = null, played = 0, clock = 0, crashed = 0, last = 0, trot = 0, shownM = -1, gpuLost = false, entering = false;
const crashFx = createCrashFx({ scene, camera, player, flashEl: $('flash'), camBase: CAM });
const blocked = () => !document.documentElement.classList.contains('ready') || gpuLost || document.body.classList.contains('wrong-orient');

function updateShot() {
  const hit = culprit && road.get(culprit);
  shot = hit ? framing(hit.g, camera, Math.max(.3, $('end-menu').querySelector('.sheet').getBoundingClientRect().top / innerHeight)) : null;
  if (!shot) camera.position.copy(CAM);
}
new ResizeObserver(() => { if (mode === 'over' && culprit) updateShot(); }).observe($('end-menu').querySelector('.sheet'));
const view = createViewport({ renderer, camera, world, pixelRatio, isRunning: () => mode === 'run', onResize: () => { chrome.resize(camera.fov); if (mode === 'over' && culprit) updateShot(); } });
let roadView = { draw: () => renderer.render(scene, camera) };
guardGpu([canvas], {
  lost: () => { gpuLost = true; errors.report('webgl-context-lost', { game: 'lane', screen: mode }); lostGpu(); pause(true); },
  restored: () => { gpuLost = false; view.fit(true); roadView.draw(); },
  dead: () => { gpuLost = true; errors.report('webgl-not-restored', { game: 'lane' }); pause(true); window.__gameFail?.(t('lost.title'), t('lost.text'), 'webgl-not-restored'); },
});
await yieldBoot();

function start() {
  if (blocked() || (mode !== 'menu' && mode !== 'over')) return;
  crashFx.clear();
  music.start();
  road.clear();
  run = createRun({ seed: crypto.getRandomValues(new Uint32Array(1))[0], on: happened });
  road.start(run.seed);
  crashed = 0;
  player.position.x = 0;
  aimHome();
  mula.persistNext(); // reload from run or end still swaps runner next visit
  player.visible = true;
  mode = 'run';
  wake(); // inside the tap, after mode: the end sheet is not hearing(), and iOS would leave the run's session 'ambient'
  last = performance.now();
  entering = true;
}
function hud() {
  const m = run.metres;
  if (m !== shownM) $('dist-n').textContent = shownM = m;
}
// what the run says as its clock goes (run.js): a thing comes or goes, she hits one or goes over a bump, or time is up
function happened(e) {
  if (e.type === 'spawn') road.show(e.thing, run.game.distance);
  else if (e.type === 'gone') road.drop(e.thing);
  else if (e.type === 'hit') crash(e.thing);
  else if (e.type === 'bump') { mula.switched(0); SFX.bump(e.thing.kind); haptic('tap'); jolt = 1; } // over a speed bump: a hop and a jolt
  else if (e.type === 'time') finish();
}
function crash(thing) {
  mode = 'crashed';
  controls.clear();
  culprit = thing;
  crashed = 0;
  SFX.crash(LAND_S, mula.voice);
  music.crash();
  haptic('miss');
  crashFx.trigger();
}
function finish() {
  mode = 'over';
  controls.clear();
  view.flush();
  music.stop(); // time's up; after a hit it has already broken off
  const m = run.metres, raised = best.raiseBest(m), hit = culprit && road.get(culprit);
  $('end-menu').classList.toggle('shot', !!hit);
  $('end-hit').hidden = !hit;
  // «Has xocat contra» over the name, as Pop's culprit: who she saw (road.js: a Nan may be shown as an epic, epics.js)
  $('end-title').textContent = hit ? NAMES[hit.kind] ?? t(`figure.${hit.kind}`) : t('end.title');
  $('end-score').textContent = t('end.metres', { m });
  $('end-sub').textContent = raised ? t('end.newRecord') : t('end.best', { m: best.best() });
  $('end-sub').classList.toggle('record', raised);
  $('hud').hidden = true;
  rankingUI.endScreen();
  $('end-menu').hidden = false;
  // time's up: no culprit, the road as it was; a hit: the camera on it, in the room the sheet leaves above it
  updateShot();
  if (RANKING && !bot && m > 0) rankingUI.publish(run);
  $('again').focus({ focusVisible: false });
}
function pause(auto = false) {
  if (mode !== 'run') return;
  mode = 'paused';
  last = null; // The browser may suspend frames until after the player resumes.
  controls.clear();
  view.flush();
  music.pause();
  $('pause-menu').toggleAttribute('data-unasked', auto);
  $('pause-menu').hidden = false;
}
// mode before wake(): a paused run is not hearing(), and iOS (audioSession) would take the tap for a silent page
function resume() { if (mode !== 'paused' || blocked()) return; mode = 'run'; wake(); music.resume(); $('pause-menu').hidden = true; }
// the play camera, behind her, looking up the road (after an end that looked at what she hit); who has run gives way to the other
function aimHome() {
  world.resetTime();
  if (played) mula.turn();
  played = 0;
  culprit = shot = null; fadeMula(1); camera.position.copy(CAM); camera.lookAt(0, 1.1, -10);
}
function toMenu() {
  mode = 'menu';
  entering = false;
  controls.clear();
  crashFx.clear();
  view.flush();
  music.home();
  aimHome();
  player.visible = false; // the home shows the road to Valls; the runner comes with «Juga» (owner, 2 Dec 2026)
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
// Escape, or a tap on a cover's backdrop (backdrop.js): a board or a card closes, a run pauses, a pause resumes
const back = () => { if (credits.close() || rankingUI.escape()) return; if (mode === 'paused') resume(); else pause(false); };
const controls = setupControls({ canvas, isRunning: () => mode === 'run', onMove: move, onBack: back });
closeOnBackdrop(back);
// Android's back button in the app (plassa/native.js): close open covers first, then end → menu → /jocs/
onNativeBack(() => {
  if (credits.close() || rankingUI.escape()) return;
  if (mode === 'over') toMenu();
  else if (mode === 'menu') exitGame('/jocs/index.html');
  else back();
});
$('play').onclick = start;
$('again').onclick = start;
$('to-menu').onclick = toMenu;
$('quit').onclick = toMenu;
$('resume').onclick = resume;
$('pause').onclick = () => pause(false);
applyWords();
setupExitLink($('back'), { capApp: CAP_APP, exitGame, moreLabel: t('more') });
onEveryGesture(unlock);
setUiSound(SFX.ui);
// ♪ on the home: the music's switch, Plassa's (sound.js music)
music.bindSwitch($('menu-music'));
soundOnPress();
setupSheetKeys({ top: () => [...document.querySelectorAll('.cover:not([hidden]):not(#boot), dialog[open]')].pop() ?? null }); // the topmost: a board over the home, a sheet over both
onPageLeave(() => pause(true));
onAppInactive(() => pause(true));
audioPage({ hearing: () => mode === 'run' || mode === 'crashed' || (mode === 'menu' && music.on()), stall: () => mode === 'run' && (pause(true), true) });
setupOrientation(() => pause(true));
stopDoubleTapZoom();
errors.context(() => ({ game: 'lane', state: mode, gl: GL_NAME }));
// a newer deploy reloads the page, but only on the home or the end sheet
watchUpdates(() => mode === 'menu' || mode === 'over');

function frame(now) {
  requestAnimationFrame(frame);
  watchAudio(now);
  if (entering) {
    entering = false;
    music.tick(run.game.speed, 0);
    $('menu').hidden = true;
    $('end-menu').hidden = true;
    $('hud').hidden = false;
    hud();
    return; // paint the HUD and begin the fade; the next road frame advances from the instant of the press
  }
  if (mode === 'paused' || gpuLost) return;
  const dt = Math.min(.15, Math.max(0, (now - (last ?? now)) / 1000));
  last = now;
  clock += dt;
  let speed = 0; // the home's road stands still
  let lift = 0; // the camera's jolt this frame (m)
  if (mode === 'run') {
    const auto = bot?.botMove(run.game, run.lane);
    if (auto) move(auto);
    played += dt;
    run.until(Math.floor(played * TICKS_PER_S)); // its events come through happened()
    speed = run.game.speed;
    music.tick(speed, run.metres);
    hud();
    const fov = view.baseFov + Math.min(7, Math.max(0, .11 * (speed - 14))); // the lens opens as she speeds up
    if (Math.abs(camera.fov - fov) > .01) { camera.fov += (fov - camera.fov) * Math.min(1, 3 * dt); camera.updateProjectionMatrix(); }
  }
  if (mode === 'crashed') {
    crashed += dt;
    speed = 0; // the hit stops her dead: nothing on the road slides through her, she bounces back out of it
    mula.crash(crashed);
    crashFx.tick(crashed);
    if (crashed >= CRASH_S) finish();
  } else if (mode === 'run') {
    const target = LANES[run.lane];
    player.position.x = run.x; // in a run, where the run has her
    const phase = mula.tick(clock, dt, speed, target - player.position.x);
    jolt = Math.max(0, jolt - dt / .25);
    camera.position.y = CAM.y + (lift = Math.sin(jolt * Math.PI) * .18);
    if (Math.sign(phase) !== Math.sign(trot)) SFX.clop(phase > 0, mula.voice);
    trot = phase;
  } else if (mode === 'over') {
    speed = 0;
    if (shot) {
      easeTo(camera, shot, dt);
      if (crashed < CRASH_S + .65) {
        crashed += dt;
        mula.crash(crashed);
        crashFx.tick(crashed, true);
        fadeMula(Math.max(0, 1 - (crashed - CRASH_S) / .6)); // out of the way while the camera comes round
      }
    }
  }
  world.advance(speed * dt, dt);
  world.near(run && mode !== 'menu' ? run.game.distance : 0, lift, clock); // the town rides the jolt: no sub-pixel slide on the campanar
  road.place(clock);
  roadView.draw();
}

showCredits($('credits'));
const credits = creditsSheet();
// Compile AND first-draw both runners (opaque + transparent fade materials) and the Alcaldessa under the boot cover so neither
// Play nor run #2 nor 1500 m pays a GPU pipeline compile hitch (docs/agents/graphics.md).
await road.warm(() => world.warm(() => warmRunMaterials(fadeMula, crashFx, () => warmScene(renderer, scene, camera))));
mula.turn(0);
await rehearseRun($('menu'), $('hud'), () => renderer.render(scene, camera));
player.visible = false; // the home shows the road to Valls; the runner comes with «Juga» (owner, 2 Dec 2026)
roadView = await createHomeRoad(renderer, scene, camera, $('menu'), LOW);
// The built settings chunk imports Lane's words from this entry. Finish module evaluation before waiting on it.
prepareHome(lines, rankingUI, roadView, () => mode === 'menu').then(() => requestAnimationFrame(frame));
if (import.meta.env.DEV) window.__lane = {
  get run() { return run?.game; }, get log() { return run?.log; }, get mode() { return mode; }, get lane() { return run?.lane ?? 1; }, get crashed() { return crashed; }, start, move,
};
