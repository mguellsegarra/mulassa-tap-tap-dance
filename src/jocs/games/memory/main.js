// Composition root: builds the pieces and wires them to the page. The rules are game.js, the 3D board.js, the levels
// figures.js, the sheets sheets.js, the sound audio.js; the page's life (keys, sound, errors, updates, GPU, boot) is Plassa's.
import '../../../platform/polyfills.js'; // first: the card back (card-art.js) draws with canvas roundRect, missing before Safari 16
import { LEVELS } from './figures.js';
import { createDeals } from './decks.js';
import { mountMainSheets } from '../../main-sheets.js';
import { setupGameInstall } from '../../install.js';
import { createBoard } from './board.js';
import { markDone, doneCount } from './levels.js';
import { renderHomeArt, createSheets } from './sheets.js';
import { t, applyWords } from './i18n.js';
import { prepareAudio, unlock, musicOn, setMusicOn, setPlayingAudio, watchAudio, SFX } from './audio.js';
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
import { hideBoot, yieldBoot } from '#plassa/boot.js';
import { bootLines } from '#plassa/boot-lines.js';
import { pageActive, onPageLeave } from '#plassa/page-leave.js';
import { setupOrientation } from '#plassa/orientation.js';
import { onNativeBack, onAppInactive, exitGame } from '#plassa/native.js';
import '#plassa/focus.js'; // keyboard vs pointer: <html data-keys> while keys drive the page

const $ = id => document.getElementById(id);
// the loaded game's recovery and WebGL messages for the shared error card
window.__gameBootWords = {
  title: t('fail.title'), text: t('fail.text'), retry: t('fail.retry'),
  webglTitle: t('fail.webglTitle'), webglText: t('fail.webglText'),
};
applyWords();
renderHomeArt();
const lines = bootLines($('boot-line')); // the boot screen's funny lines; it leaves at a line's end
let board = null, game = null, buttons = [], booted = false, gpuLost = false;
let run = null, missing = null, deals = null;
errors.context(() => ({
  game: 'memory',
  level: run ? (run.free ? `free-${run.free}` : LEVELS[run.i].id) : 'none',
  booted, gl: GL_NAME,
}));

const room = () => $('area').getBoundingClientRect();
const clearButtons = () => { for (const b of buttons) b.remove(); buttons = []; };

const sheets = createSheets({
  onBare() {
    run = null; game = null; missing = null;
    clearButtons();
    setPlayingAudio(false);
    deals?.clear();
  },
  onPlayLevel: (i, free, from) => play(i, free, from),
});
sheets.setPlayInert(true);

function paint() {
  if (!game) return;
  const n = game.moves;
  $('moves-line').textContent = t('moves.count', { n, count: n });
  game.cards.forEach((c, i) => {
    buttons[i].setAttribute('aria-label', c.up ? c.figure.name : t('card.down', { n: i + 1 }));
    buttons[i].setAttribute('aria-disabled', String(c.up));
  });
}

function layout() {
  if (!game || !board) { board?.resize(); return; }
  board.layout(room()).forEach((r, i) => {
    Object.assign(buttons[i].style, {
      left: `${r.left}px`, top: `${r.top}px`,
      width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px`,
    });
  });
}

// A miss on show (its two cards up): a tap on another card hides it at once and counts, no waiting out its pause
function hideMiss() {
  if (!missing || !game) return;
  const { a, b } = missing;
  missing = null;
  game.hide();
  paint();
  return Promise.all([board.flip(a, false), board.flip(b, false)]);
}

const covered = () => !pageActive() || document.body.classList.contains('wrong-orient');

async function turn(i) {
  if (!run || gpuLost || $('page').inert || !$('next-menu').hidden || !$('quit-menu').hidden || covered()) return;
  const mine = run, deck = game;
  if (missing && !game.cards[i].up) hideMiss();
  const res = game.flip(i);
  if (!res) return;
  board.hover(i, false);
  SFX.flip();
  paint();
  $('live').textContent = res.card.figure.name;
  // Persist completion immediately when rules declare the win, so backing out mid-animation never loses the level.
  if (res.type === 'match' && res.won && !mine.free) markDone(mine.i);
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
async function deal(mine) {
  const level = mine.free ? LEVELS.at(-1) : LEVELS[mine.i];
  // Let the level title paint before the hit targets are laid out and the first table draw is submitted.
  const [next] = await Promise.all([deals.take(level, mine.free), yieldBoot()]);
  if (!next || run !== mine) return;
  game = next; missing = null;
  clearButtons();
  buttons = game.cards.map((_, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'card-btn';
    b.addEventListener('click', () => turn(i));
    const glow = on => { if (game?.cards[i]) board.hover(i, on && !game.cards[i].up); };
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') glow(true); });
    b.addEventListener('pointerleave', () => glow(false));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) glow(true); });
    b.addEventListener('blur', () => glow(false));
    $('page').append(b);
    return b;
  });
  layout();
  paint();
  await board.deal();
}

const backLabelFor = from => (from === 'levels' ? t('hud.back') : from === 'free' ? t('home.free') : t('back.home'));

async function play(i, free = 0, from = 'home') {
  const idx = Number.isInteger(i) ? Math.max(0, Math.min(i, LEVELS.length - 1)) : 0;
  const level = LEVELS[idx];
  const mine = run = { i: idx, free, from };
  setPlayingAudio(true);
  sheets.hideCovers();
  sheets.setPlayInert(true);
  $('hud-back').setAttribute('aria-label', backLabelFor(from));
  $('next-num').hidden = !!mine.free; // a Sorpresa is no level of the 8
  $('next-num').textContent = t('next.num', { n: idx + 1, total: LEVELS.length });
  $('next-name').textContent = $('level-name').textContent = mine.free ? t('free.name') : t(`level.${level.id}`);
  $('next-cards').textContent = t('next.cards', { n: mine.free || (level.cards ?? level.figures.length * 2) });
  $('next-menu').hidden = false;
  try {
    await Promise.all([deal(mine), new Promise(go => setTimeout(go, 1400))]); // wait for cards to land and title hold
  } catch (err) {
    errors.capture(err, { game: 'memory', where: 'level', memoryLevel: level.id }); // a picture that would not load
    if (run === mine) { $('next-menu').hidden = true; sheets.toHome(); $('pitch').textContent = t('fail.level'); }
    return;
  }
  if (run !== mine) return; // left meanwhile
  $('next-menu').hidden = true;
  if (!gpuLost) sheets.setPlayInert(false);
}

async function levelDone() {
  board.finale();
  SFX.win();
  haptic('big');
  const mine = run;
  await board.wait(1300);
  if (run !== mine) return;
  run = null;
  setPlayingAudio(false);
  if (mine.free) sheets.freeSheet(mine.free);
  else sheets.levelSheet(mine.i);
}

const playFree = n => play(0, +n, 'free');

$('play').addEventListener('click', () => {
  const done = doneCount();
  if (done >= LEVELS.length) return sheets.showLevels();
  play(done, 0, 'home');
});
$('home-free').addEventListener('click', sheets.showFreePick);
$('home-levels').addEventListener('click', sheets.showLevels);
$('free-pick-back').addEventListener('click', sheets.toHome);
$('levels-back').addEventListener('click', sheets.toHome);
$('next-level').addEventListener('click', () => play(sheets.doneAt + 1, 0, 'levels'));
$('to-levels').addEventListener('click', () => (sheets.doneAt + 1 >= LEVELS.length ? sheets.toHome() : sheets.showLevels()));
// ‹ with cards already turned and pairs left: ask first, a tap by mistake must not lose a game half played
const midGame = () => !!run && !!game && game.moves > 0 && game.pairs < game.total;
function leave() {
  if (!midGame()) return sheets.leaveTo(run?.from);
  sheets.openQuit();
}
$('hud-back').addEventListener('click', leave);
$('quit-stay').addEventListener('click', sheets.closeQuit);
$('quit-go').addEventListener('click', () => sheets.leaveTo(run?.from));
// Sorpresa's three size tiles and its end sheet's replay: fresh figures at that size
for (const b of document.querySelectorAll('.pick-num')) b.addEventListener('click', () => playFree(b.dataset.cards));
$('free-next').addEventListener('click', () => playFree($('free-next').dataset.cards));
$('free-back').addEventListener('click', sheets.toHome);
// the way back replaces this page (location.replace, the app's launcher: native.js); still a real link for a new tab
$('back').addEventListener('click', e => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  exitGame($('back').href);
});
const musicBtns = document.querySelectorAll('.music-btn'); // the HUD's, the home's and the pickers'
const syncMusicBtn = () => {
  for (const b of musicBtns) {
    b.setAttribute('aria-pressed', String(musicOn()));
    b.querySelector('.music-off').toggleAttribute('hidden', musicOn());
  }
};
for (const b of musicBtns) b.addEventListener('click', () => { setMusicOn(!musicOn()); syncMusicBtn(); });
syncMusicBtn();

const back = () => {
  if (document.querySelector('dialog[open]') || !$('next-menu').hidden) return;
  if (!$('quit-menu').hidden) sheets.closeQuit(); // Escape on the question: stay
  else if (!$('free-pick-menu').hidden || !$('levels-menu').hidden) sheets.toHome();
  else if (run) leave();
  else if (!$('done-menu').hidden) (sheets.doneAt + 1 >= LEVELS.length ? sheets.toHome() : sheets.showLevels());
  else if (!$('free-menu').hidden) sheets.toHome();
};
addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
// Android's back button in the app (native.js handles open <dialog> first): as Escape, or exit from home
onNativeBack(() => (!$('home').hidden ? exitGame('/jocs/index.html') : back()));
closeOnBackdrop(back);
setupSheetKeys({ top: () => [...document.querySelectorAll('.cover:not([hidden]):not(#boot), dialog[open]')].pop() ?? null });
stopDoubleTapZoom(); // turning cards is quick taps: an iPhone would zoom
onEveryGesture(unlock); // the first tap the browser counts starts the music
setUiSound(SFX.ui);
soundOnPress();
setupOrientation(() => { if (missing) hideMiss(); });
// no clock to stop: a miss left showing turns back, so the table is clean on coming back (taps wait while covered)
const cleanMiss = () => { if (missing) hideMiss(); };
onPageLeave(cleanMiss);
onAppInactive(cleanMiss);
setInterval(() => { if (pageActive()) watchAudio(performance.now()); }, 250);
// a newer deploy reloads the page only on the settled home with no open sheet/dialog
watchUpdates(() => !run && sheets.isHomeQuiet());
// Inspect a deal or open a level on the dev server.
if (import.meta.env.DEV) window.__memory = { get game() { return game; }, get run() { return run; }, from: i => play(i) };

// The boot, under the boot screen's running Mulassa: the 3D and its programs, the fonts, a line read whole; then the home.
mountMainSheets();
setupGameInstall('menu-install');
await yieldBoot();
window.__gameBootStep = 'board'; // where a stalled boot stood, for its report (plassa/boot-watchdog.js)
board = await createBoard($('scene')); // no WebGL: the base's card is up (gpu-guard.js rendererOrCard)
// Registered after WebGLRenderer so Three.js clears _isContextLost before our restored redraw runs.
guardGpu([$('scene')], {
  lost: () => { gpuLost = true; sheets.setPlayInert(true); errors.report('webgl-context-lost', { game: 'memory' }); lostGpu(); },
  restored: () => {
    gpuLost = false;
    if (run && $('next-menu').hidden && $('quit-menu').hidden) sheets.setPlayInert(false);
    requestAnimationFrame(() => board?.draw());
  },
  dead: () => { errors.report('webgl-not-restored', { game: 'memory' }); window.__gameFail?.(t('lost.title'), t('lost.text'), 'webgl-not-restored'); },
});
window.__gameBootStep = 'warm';
await board.warm();
deals = createDeals(board);
deals.warm(LEVELS[doneCount()]);
new ResizeObserver(() => layout()).observe($('area'));
await yieldBoot();
prepareAudio();
window.__gameBootStep = 'fonts';
await document.fonts.ready;
window.__gameBootStep = 'sheets';
await sheets.warm();
window.__gameBootStep = 'lines';
await lines.finished();
booted = true;
sheets.syncHome();
for (const id of ['play', 'home-free', 'home-levels']) $(id).disabled = false;
requestAnimationFrame(() => {
  document.documentElement.classList.add('ready');
  errors.start(); // the SDK loads when the browser is idle (nothing at all without a DSN)
  // the tap the music needs (tap-start.js), as Pop's: the title and the five figures big; the row fades, the title glides home
  waitForTap({
    label: t('home.tap'), onGo: unlock, into: $('play').closest('.home-sheet'),
    art: $('row'), title: document.querySelector('.memory-title'),
  });
  setTimeout(hideBoot, 400);
});
