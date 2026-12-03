// One board owns one deck's textures. Prepare the home button's next level during boot.
import { createGame, shuffled } from './game.js';

export function createDeals(board) {
  let opening = null;
  async function prepare(level, free) {
    const pairs = (free || level.cards || level.figures.length * 2) / 2;
    const deck = createGame(shuffled(level.figures).slice(0, pairs));
    return await board.setLevel(deck) ? deck : null;
  }
  return {
    warm(level) {
      if (!level) return;
      const entry = opening = { level, ready: prepare(level) };
      entry.ready.catch(() => { if (entry === opening) opening = null; }); // retry a missing photo on Play
    },
    clear() { opening = null; board.clear(); },
    take(level, free) {
      const cached = !free && opening?.level === level ? opening : null;
      opening = null;
      if (cached) return cached.ready;
      return prepare(level, free);
    },
  };
}
