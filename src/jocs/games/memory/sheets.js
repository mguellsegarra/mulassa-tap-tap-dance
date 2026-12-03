// Memory's home art, covers and sheet transitions. Keeps UI cover state and focus handling out of main.js.
import { LEVELS, pictureOf } from './figures.js';
import { renderLevels, doneCount } from './levels.js';
import { escutImg, escutFallback } from '../../../ui/escuts.js';
import { COLLA_VELLA, COLLA_JOVES } from '../../../ui/badge-art.js';
import { UAF_FLAME } from '../../../ui/uaf-logo.js';
import { PESSIGOLLA_MARK } from '../../../ui/pessigolla-logo.js';
import { TURBA_MARK, CALCOT_MARK } from '../../../ui/bou-valls-logos.js';
import { t } from './i18n.js';
import { CAP_APP } from '#plassa/native.js';

const $ = id => document.getElementById(id);
export const COVERS = ['home', 'free-pick-menu', 'levels-menu', 'done-menu', 'free-menu', 'quit-menu'];

export function renderHomeArt() {
  $('row').innerHTML = LEVELS[1].figures.slice(0, 5).map(x => `<img src="${pictureOf(x)}" alt="">`).join('');
  // the organisations represented on the cards; proper names, never translated
  const entities = [
    [escutImg('valls'), 'Ajuntament de Valls'], // i18n-ok: proper names
    ['', 'Central Cultural de Valls'], // i18n-ok: proper names
    [UAF_FLAME, 'Unió Anelles de la Flama'], // i18n-ok: proper names
    [PESSIGOLLA_MARK, 'La Pessigolla'], // i18n-ok: proper names
    [TURBA_MARK, 'La Turba'], // i18n-ok: proper names
    [COLLA_VELLA, 'Colla Vella dels Xiquets de Valls'], // i18n-ok: proper names
    [CALCOT_MARK, 'El Calçot'], // i18n-ok: proper names
    [COLLA_JOVES, 'Colla Joves Xiquets de Valls'], // i18n-ok: proper names
  ];
  $('entity-row').innerHTML = entities.map(([mark, name]) => `<span class="entity">${mark}<span>${name}</span></span>`).join('');
  escutFallback($('entity-row'));
  // not from the games menu (a shared link, a typed address, a reload): the corner's bubble invites to more games
  if (!CAP_APP && (!document.referrer.startsWith(`${location.origin}/`) || performance.getEntriesByType('navigation')[0]?.type === 'reload')) {
    $('back').classList.add('more');
    $('back').querySelector('.exit-tip').textContent = t('more');
  }
}

export function createSheets({ onBare, onPlayLevel }) {
  let doneAt = 0, quitReturn = null;
  const setPlayInert = on => { $('page').inert = on; $('hud').inert = on; };
  const hideCovers = () => { for (const id of COVERS) $(id).hidden = true; };

  function syncHome() {
    const done = doneCount();
    const allDone = done >= LEVELS.length;
    $('play-label').textContent = allDone ? t('home.levels') : done > 0 ? t('play.level', { n: done + 1 }) : t('play');
    $('home-levels').hidden = allDone;
    $('pitch').textContent = t('home.pitch');
  }
  function bare(id) {
    onBare();
    setPlayInert(true);
    for (const c of COVERS) $(c).hidden = c !== id;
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
    renderLevels($('level-grid'), i => onPlayLevel(i, 0, 'levels'), t).focus({ focusVisible: false });
  }
  function leaveTo(where) {
    if (where === 'levels') showLevels();
    else if (where === 'free') showFreePick();
    else toHome();
  }
  function levelSheet(levelIndex) {
    doneAt = levelIndex;
    setPlayInert(true);
    const allDone = doneAt + 1 >= LEVELS.length;
    $('done-title').textContent = allDone ? t('done.all', { total: LEVELS.length }) : t('done.title');
    $('next-level').hidden = allDone;
    if (!allDone) $('next-level').textContent = t('play.level', { n: doneAt + 2 });
    $('to-levels').classList.toggle('btn-primary', allDone);
    $('to-levels').textContent = allDone ? t('back.home') : t('home.levels');
    $('done-menu').hidden = false;
    (allDone ? $('to-levels') : $('next-level')).focus({ focusVisible: false });
  }
  function freeSheet(cardCount) {
    setPlayInert(true);
    $('free-next').dataset.cards = cardCount;
    $('free-next').textContent = t('free.again', { n: cardCount });
    $('free-menu').hidden = false;
    $('free-next').focus({ focusVisible: false });
  }
  function openQuit() {
    quitReturn = document.activeElement instanceof HTMLElement ? document.activeElement : $('hud-back');
    setPlayInert(true);
    $('quit-menu').hidden = false;
    $('quit-stay').focus({ focusVisible: false });
  }
  function closeQuit() {
    $('quit-menu').hidden = true;
    setPlayInert(false);
    (quitReturn?.isConnected ? quitReturn : $('hud-back')).focus({ focusVisible: false });
    quitReturn = null;
  }
  const isHomeQuiet = () => !$('home').hidden && !document.querySelector('dialog[open]');
  // Paint #home and #quit-menu once under the opaque #boot cover so their first real show skips GPU pipeline compiles.
  async function warm() {
    const home = $('home'), quit = $('quit-menu');
    home.style.visibility = 'visible';
    quit.inert = true; quit.hidden = false;
    await new Promise(go => requestAnimationFrame(() => requestAnimationFrame(go)));
    quit.hidden = true; quit.inert = false;
    home.style.visibility = '';
  }

  return {
    get doneAt() { return doneAt; },
    hideCovers, setPlayInert, syncHome, toHome, showFreePick, showLevels,
    leaveTo, levelSheet, freeSheet, openQuit, closeQuit, isHomeQuiet, warm,
  };
}
