// Pop's board on its page: the games' board (src/jocs/ranking/ui.js) with Pop's run, its level under each name and the run
// the name step shows («60 · FÀCIL», the level in its colour, as the main game's «95% a FÀCIL · ★★★»).
import { RUN_VERSION } from './run.js';
import { raiseBest } from './best.js';
import { levelPill } from '#plassa/board.js';
import { setupRankingUI as setupBoard, SUPABASE } from '../../ranking/ui.js';

export { RANKING } from '../../ranking/ui.js';
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });

export const setupRankingUI = ({ t, ...rest }) => setupBoard({
  ...rest, t, game: 'pop', raiseBest,
  service: () => (SUPABASE ? import('./ranking.js') : import('./ranking-mock.js')),
  body: run => ({ v: RUN_VERSION, seed: run.seed, level: run.level, cols: run.game.cols, rows: run.game.rows, ticks: run.ticks, taps: run.log, points: run.game.points, hits: run.game.hits }),
  sub: r => (r.level == null ? [] : [levelPill(r.level, t(`level.${r.level}`))]),
  runLine: w => [`${w.points} · `, el('span', `lvt lvt${w.level}`, t(`level.${w.level}`))],
});
