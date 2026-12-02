// The level picker: the 8 levels as tiles, open in order (the levels done, and the next one), a stamp on each one done.
// What it shows is this device's progress (memory-levels-done: how many in a row are done); main.js plays what is picked.
import { LEVELS, pictureOf } from './figures.js';
import { t } from './i18n.js';
import { deviceBest } from '#plassa/best.js';

const { best: doneCount, raiseBest } = deviceBest('memory-levels-done');
export { doneCount };
export const markDone = i => raiseBest(i + 1); // only ever rises: replaying an early level keeps the later ones open

// each tile's picture: the first of its figures no earlier tile shows
const shown = new Set();
const faces = LEVELS.map(l => { const f = l.figures.find(x => !shown.has(x.id)) ?? l.figures[0]; shown.add(f.id); return f; });

export function renderLevels(grid, pick) {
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
