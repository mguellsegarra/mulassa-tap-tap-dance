// The level picker: the 8 levels as tiles, open in order (the levels done, and the next one), a stamp on each one done.
// What it shows is this device's progress (memory-levels-done: how many in a row are done); main.js plays what is picked.
import { LEVELS, pictureOf } from './figures.js';
import { store } from '#plassa/storage.js';

const KEY = 'memory-levels-done';
let memDone = 0; // keeps progress for this visit even if localStorage rejects writes (private mode / quota)
export function doneCount() {
  const raw = store.get(KEY);
  const n = raw == null || raw === '' ? 0 : Number(raw);
  const saved = Number.isInteger(n) && n >= 0 && n <= LEVELS.length ? n : 0;
  return Math.max(memDone, saved);
}
export function markDone(i) {
  const next = i + 1;
  if (!Number.isInteger(next) || next <= doneCount() || next > LEVELS.length) return false;
  memDone = next;
  store.set(KEY, next);
  return true;
}

// each tile's picture: the first of its figures no earlier tile shows
const shown = new Set();
const faces = LEVELS.map(l => { const f = l.figures.find(x => !shown.has(x.id)) ?? l.figures[0]; shown.add(f.id); return f; });

export function renderLevels(grid, pick, t) {
  const done = doneCount();
  grid.replaceChildren(...LEVELS.map((level, i) => {
    const b = document.createElement('button'), open = i <= done, cards = level.cards ?? level.figures.length * 2;
    b.type = 'button';
    b.className = 'level-tile';
    b.classList.toggle('done', i < done);
    b.disabled = !open;
    b.innerHTML = `<img src="${pictureOf(faces[i])}" alt=""><span><b></b><small></small></span>`;
    b.querySelector('b').textContent = t(`level.${level.id}`);
    b.querySelector('small').textContent = `${i + 1} · ${t('next.cards', { n: cards })}`; // its number by its cards: the name gets the line
    if (!open) b.setAttribute('aria-label', `${i + 1}. ${t(`level.${level.id}`)}, ${t('locked')}`);
    b.addEventListener('click', () => pick(i));
    return b;
  }));
  return grid.querySelector('.level-tile:not(:disabled):not(.done)') ?? grid.querySelector('.level-tile'); // where the focus goes
}
