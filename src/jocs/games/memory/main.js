// Composition root: builds the pieces and wires them to the page. The rules are game.js, the 3D board.js, the levels
// figures.js, the sound audio.js; the page's life (keys, sound, errors, updates, GPU, boot) is Plassa's.
import { LEVELS, pictureOf } from './figures.js';
import { createGame, shuffled } from './game.js';
import { store } from '#plassa/storage.js';
import { mountMainSheets } from '../../main-sheets.js';
import { setupGameInstall } from '../../install.js';
import { createBoard } from './board.js';
import { renderLevels, markDone, doneCount } from './levels.js';
import { escutSvg } from '../../../ui/escuts.js';
import { UAF_FLAME } from '../../../ui/uaf-logo.js';
import { PESSIGOLLA_MARK } from '../../../ui/pessigolla-logo.js';
import { TURBA_MARK, CALCOT_MARK } from '../../../ui/bou-valls-logos.js';
import { t, applyWords } from './i18n.js';
import { unlock, musicOn, setMusicOn, watchAudio, SFX } from './audio.js';
import { haptic } from '#plassa/haptics.js';
import { guardGpu } from '#plassa/gpu-guard.js';
import { lostGpu, GL_NAME } from '#plassa/quality.js';
import { errors } from '#plassa/errors.js';
import { watchUpdates } from '#plassa/update-watch.js';
import { stopDoubleTapZoom } from '#plassa/double-tap.js';
import { onEveryGesture } from '#plassa/gesture.js';
import { setUiSound, soundOnPress } from '#plassa/ui-sound.js';
import { waitForTap } from '#plassa/tap-start.js';
import { setupSheetKeys } from '#plassa/sheet-keys.js';
import { closeOnBackdrop } from '#plassa/backdrop.js';
import { bootLines } from '#plassa/boot-lines.js';
import { pageActive, onPageLeave } from '#plassa/page-leave.js';
import { setupOrientation } from '#plassa/orientation.js';
import { onNativeBack, exitGame } from '#plassa/native.js';
import '#plassa/focus.js'; // keyboard vs pointer: <html data-keys> while keys drive the page

const $ = id => document.getElementById(id);
// the error card's words in the player's language, for the shared boot watchdog (Catalan until here)
window.__gameBootWords = { title: t('fail.title'), text: t('fail.text'), retry: t('fail.retry'), webglTitle: t('fail.webglTitle'), webglText: t('fail.webglText') };
applyWords();
const lines = bootLines($('boot-line')); // the boot screen's funny lines; it leaves at a line's end
let board = null, game = null, buttons = [], booted = false;
errors.context(() => ({ game: 'memory', level: run ? (run.free ? `free-${run.free}` : LEVELS[run.i].id) : 'none', booted, gl: GL_NAME }));
let run = null;

$('row').innerHTML = LEVELS[1].figures.slice(0, 5).map(x => `<img src="${pictureOf(x)}" alt="">`).join('');
// the entities whose figures the cards show, each with the mark the main game credits it with; proper names, never translated
$('entity-row').innerHTML = [[escutSvg('valls'), 'Ajuntament de Valls'], [UAF_FLAME, 'Unió Anelles de la Flama'], // i18n-ok: proper names
  [PESSIGOLLA_MARK, 'La Pessigolla'], [TURBA_MARK, 'La Turba'], [CALCOT_MARK, 'El Calçot']] // i18n-ok: proper names
  .map(([mark, name]) => `<span class="entity">${mark}<span>${name}</span></span>`).join('');
const room = () => $('area').getBoundingClientRect();

function paint() {
  const n = game.moves;
  $('moves-line').textContent = t('moves.count', { n, count: n });
  game.cards.forEach((c, i) => {
    buttons[i].setAttribute('aria-label', c.up ? c.figure.name : t('card.down', { n: i + 1 }));
    buttons[i].setAttribute('aria-disabled', c.up);
  });
}

function layout() {
  if (!game) return;
  board.layout(room()).forEach((r, i) => {
    Object.assign(buttons[i].style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
  });
}

// A miss on show (its two cards up): a tap on another card hides it at once and counts, no waiting out its pause
let missing = null;
function hideMiss() {
  const { a, b } = missing;
  missing = null;
  game.hide();
  paint();
  return Promise.all([board.flip(a, false), board.flip(b, false)]);
}

const covered = () => !pageActive() || document.body.classList.contains('wrong-orient');

async function turn(i) {
  if (!run || !$('next-menu').hidden || covered()) return;
  const mine = run, deck = game;
  if (missing && !game.cards[i].up) hideMiss();
  const res = game.flip(i);
  if (!res) return;
  board.hover(i, false);
  SFX.flip();
  paint();
  $('live').textContent = res.card.figure.name;
  await board.flip(i, true);
  if (run !== mine || game !== deck) return;
  if (res.type === 'match') {
    $('live').textContent = t('card.pair', { name: res.card.figure.name });
    SFX.match();
    haptic('hit');
    await board.match(res.a, res.b);
    if (res.won && run === mine && game === deck) levelDone();
  } else if (res.type === 'miss') {
    SFX.miss();
    const shown = missing = { a: res.a, b: res.b };
    await Promise.all([board.miss(res.a), board.miss(res.b)]);
    await board.wait(500);
    if (missing === shown && run === mine && game === deck) await hideMiss(); // else a tap already hid it
  }
}

// a level's cards: its own count (the last level's is fixed, the same on every screen), the figures drawn at random
async function deal() {
  const level = run.free ? LEVELS.at(-1) : LEVELS[run.i];
  const pairs = (run.free || level.cards || level.figures.length * 2) / 2;
  const figures = shuffled(level.figures).slice(0, pairs);
  const next = createGame(figures);
  await board.setLevel(figures, next.cards.length); // rejects if a picture can't load
  game = next; missing = null; // a miss left on the last table (a quit mid-pause) is not this one's
  for (const b of buttons) b.remove();
  buttons = game.cards.map((_, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'card-btn';
    b.addEventListener('click', () => turn(i));
    const glow = on => board.hover(i, on && !game.cards[i].up);
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') glow(true); });
    b.addEventListener('pointerleave', () => glow(false));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) glow(true); });
    b.addEventListener('blur', () => glow(false));
    $('page').append(b);
    return b;
  });
  $('hud').inert = false;
  layout();
  paint();
  board.deal(game);
}

async function play(i, free = 0, from = 'home') {
  const mine = run = { i, free, from };
  for (const id of COVERS) $(id).hidden = true;
  const level = LEVELS[i];
  $('next-num').hidden = !!mine.free; // a Sorpresa is no level of the 8
  $('next-num').textContent = t('next.num', { n: i + 1, total: LEVELS.length });
  $('next-name').textContent = $('level-name').textContent = mine.free ? t('free.name') : t(`level.${level.id}`);
  $('next-cards').textContent = t('next.cards', { n: mine.free || (level.cards ?? level.figures.length * 2) });
  $('next-menu').hidden = false;
  try {
    await Promise.all([deal(), new Promise(go => setTimeout(go, 1400))]); // not board.wait: setLevel drops the board's pending moves
  } catch (err) {
    errors.capture(err, { game: 'memory', where: 'level', level: level.id }); // a picture that would not load
    if (run === mine) { run = null; $('next-menu').hidden = true; toHome(); $('pitch').textContent = t('fail.level'); }
    return;
  }
  if (run !== mine) return; // left meanwhile
  $('next-menu').hidden = true;
}

async function levelDone() {
  board.finale();
  SFX.win();
  haptic('big');
  if (!run.free) markDone(run.i);
  const mine = run;
  await board.wait(1300);
  if (run !== mine) return;
  if (run.free) freeSheet();
  else levelSheet();
}

// A level played alone, done: explicit next level or back to the levels (after the 8th, back home)
let doneAt = 0;
function levelSheet() {
  doneAt = run.i;
  run = null;
  const allDone = doneAt + 1 >= LEVELS.length;
  $('done-title').textContent = allDone ? t('done.all', { total: LEVELS.length }) : t('done.title');
  $('next-level').hidden = allDone;
  if (!allDone) $('next-level').textContent = t('play.level', { n: doneAt + 2 });
  $('to-levels').classList.toggle('btn-primary', allDone);
  $('to-levels').textContent = allDone ? t('back.home') : t('home.levels');
  $('done-menu').hidden = false;
  (allDone ? $('to-levels') : $('next-level')).focus({ focusVisible: false });
}

// A Sorpresa done: another round of the same size with fresh figures, or back home
function freeSheet() {
  const n = run.free;
  run = null;
  $('free-next').dataset.cards = n;
  $('free-next').textContent = t('free.again', { n });
  $('free-menu').hidden = false;
  $('free-next').focus({ focusVisible: false });
}
const playFree = n => { store.set('memory-free-cards', n); play(0, +n, 'free'); };

const COVERS = ['home', 'free-pick-menu', 'levels-menu', 'done-menu', 'free-menu', 'quit-menu'];
// a screen over the bare table: no cards, no HUD behind it
function bare(id) {
  run = null;
  board.clear();
  $('hud').inert = true;
  for (const c of COVERS) $(c).hidden = c !== id;
}
function syncHome() {
  const done = doneCount();
  $('play-label').textContent = done > 0 && done < LEVELS.length ? t('play.level', { n: done + 1 }) : t('play');
}
function toHome() {
  syncHome();
  bare('home');
  $('play').focus({ focusVisible: false });
}
function showFreePick() {
  bare('free-pick-menu');
  document.querySelector('#free-pick-menu .pick-num').focus({ focusVisible: false });
}
function showLevels() {
  bare('levels-menu');
  renderLevels($('level-grid'), i => play(i, 0, 'levels')).focus({ focusVisible: false });
}
function leaveTo(where) {
  if (where === 'levels') showLevels();
  else if (where === 'free') showFreePick();
  else toHome();
}
$('play').addEventListener('click', () => { const done = doneCount(); play(done < LEVELS.length ? done : LEVELS.length - 1, 0, 'home'); });
$('home-free').addEventListener('click', showFreePick);
$('home-levels').addEventListener('click', showLevels);
$('free-pick-back').addEventListener('click', toHome);
$('levels-back').addEventListener('click', toHome);
$('next-level').addEventListener('click', () => play(doneAt + 1, 0, 'levels'));
$('to-levels').addEventListener('click', () => { if (doneAt + 1 >= LEVELS.length) toHome(); else showLevels(); });
// ‹ with cards already turned and pairs left: ask first, a tap by mistake must not lose a game half played
const midGame = () => !!run && !!game && game.moves > 0 && game.pairs < game.total;
function leave() {
  if (!midGame()) return leaveTo(run?.from);
  $('quit-menu').hidden = false;
  $('quit-stay').focus({ focusVisible: false });
}
$('hud-back').addEventListener('click', leave);
$('quit-stay').addEventListener('click', () => { $('quit-menu').hidden = true; });
$('quit-go').addEventListener('click', () => leaveTo(run?.from));
// Sorpresa's three size tiles and its end sheet's replay: fresh figures at that size
for (const b of document.querySelectorAll('.pick-num')) b.addEventListener('click', () => playFree(b.dataset.cards));
$('free-next').addEventListener('click', () => playFree($('free-next').dataset.cards));
$('free-back').addEventListener('click', toHome);
// the way back replaces this page (location.replace, the app's launcher: native.js); still a real link for a new tab
$('back').addEventListener('click', e => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  exitGame($('back').href);
});
const musicBtns = document.querySelectorAll('.music-btn'); // the HUD's, the home's and the pickers'
const syncMusicBtn = () => { for (const b of musicBtns) { b.setAttribute('aria-pressed', musicOn()); b.querySelector('.music-off').toggleAttribute('hidden', musicOn()); } };
for (const b of musicBtns) b.addEventListener('click', () => { setMusicOn(!musicOn()); syncMusicBtn(); });
syncMusicBtn();

const back = () => {
  if (document.querySelector('dialog[open]') || !$('next-menu').hidden) return;
  if (!$('quit-menu').hidden) $('quit-menu').hidden = true; // Escape on the question: stay
  else if (!$('free-pick-menu').hidden || !$('levels-menu').hidden) toHome();
  else if (run) leave();
  else if (!$('done-menu').hidden) (doneAt + 1 >= LEVELS.length ? toHome() : showLevels());
  else if (!$('free-menu').hidden) toHome();
};
addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
// Android's back button in the app: as Escape, and from the levels with no game on to the games menu
onNativeBack(() => { const dialog = [...document.querySelectorAll('dialog[open]')].pop(); if (dialog) dialog.close(); else if (!$('home').hidden) exitGame('/jocs/index.html'); else back(); });
closeOnBackdrop(back);
setupSheetKeys({ top: () => [...document.querySelectorAll('.cover:not([hidden]):not(#boot), dialog[open]')].pop() ?? null });
stopDoubleTapZoom(); // turning cards is quick taps: an iPhone would zoom
onEveryGesture(unlock); // the first tap the browser counts starts the music
setUiSound(SFX.ui);
soundOnPress();
setupOrientation(() => {});
// no clock to stop: a miss left showing turns back, so the table is clean on coming back (taps wait while covered)
onPageLeave(() => { if (missing) hideMiss(); });
setInterval(() => watchAudio(performance.now()), 250); // a clock standing still (page-audio.js); no frame loop to hang it on
// a newer deploy reloads the page, never in the middle of a game
watchUpdates(() => !run);
guardGpu([$('scene')], {
  lost: () => { errors.report('webgl-context-lost', { game: 'memory' }); lostGpu(); },
  restored: () => board?.draw(),
  dead: () => { errors.report('webgl-not-restored', { game: 'memory' }); window.__gameFail?.(t('lost.title'), t('lost.text'), 'webgl-not-restored'); },
});
// Inspect a deal or open a level on the dev server.
if (import.meta.env.DEV) window.__memory = { get game() { return game; }, get run() { return run; }, from: i => play(i) };

// The boot, under the boot screen's running Mulassa: the 3D and its programs, the fonts, a line read whole; then the home.
mountMainSheets();
setupGameInstall('menu-install');
board = await createBoard($('scene')); // no WebGL: the base's card is up (gpu-guard.js rendererOrCard)
addEventListener('resize', layout);
await board.warm();
await document.fonts.ready;
await lines.finished();
booted = true;
syncHome();
for (const id of ['play', 'home-free', 'home-levels']) $(id).disabled = false;
requestAnimationFrame(() => {
  document.documentElement.classList.add('ready');
  errors.start(); // the SDK loads when the browser is idle (nothing at all without a DSN)
  // the tap the music needs (tap-start.js), as Pop's: the title and the five figures big; the row fades, the title glides home
  waitForTap({ label: t('home.tap'), onGo: unlock, into: $('play').closest('.home-sheet'), art: $('row'), title: document.querySelector('.memory-title') });
  setTimeout(() => { $('boot').hidden = true; }, 400); // kept, still: the error card comes up in it
});
