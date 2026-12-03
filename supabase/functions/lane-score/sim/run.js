// One Lane run on a fixed clock of TICKS_PER_S: the rules stepped in one order, her slide to her lane with them. The page plays
// through it and the server's replay (supabase/functions/lane-score) runs the same file over the page's log, so both reach the
// same metres. The log is the lane changes only: pairs [tick, dir] (dir 0 left, 1 right), each made after `tick` steps.
import { newRun, step, seeded, LANES } from './rules.js';

export const RUN_VERSION = 4; // bump whenever a change here or in rules.js changes what a log scores
export const TICKS_PER_S = 120;
const DT = 1 / TICKS_PER_S, SLIDE = 14; // how fast she slides into her lane, per second
// a run ends on its own here, under the server's limits (verify.js), so a long one is never refused
export const MAX_RUN_S = 20 * 60, MAX_RUN_MOVES = 8000;

// on(event): the rules' spawn, gone, hit and bump, and 'time' when the run's cap ends it
export function createRun({ seed, on = () => {} }) {
  const game = newRun(seeded(seed)), log = [];
  let ticks = 0, lane = 1, x = 0;
  const timeUp = () => { if (!game.over) { game.over = true; on({ type: 'time' }); } };
  return {
    game, log, seed,
    get ticks() { return ticks; },
    get lane() { return lane; },
    get x() { return x; },
    get metres() { return Math.floor(game.distance); },
    // → whether she moved (not past the edge lanes, not after the end)
    move(dir) {
      const to = Math.max(0, Math.min(2, lane + dir));
      if (game.over || to === lane) return false;
      lane = to;
      log.push(ticks, dir > 0 ? 1 : 0);
      if (log.length / 2 >= MAX_RUN_MOVES) timeUp();
      return true;
    },
    // run the clock up to `target` ticks, or to the end of the run
    until(target) {
      while (ticks < target && !game.over) {
        for (const e of step(game, DT, x)) on(e);
        x += (LANES[lane] - x) * Math.min(1, SLIDE * DT);
        ticks += 1;
        if (ticks >= MAX_RUN_S * TICKS_PER_S) timeUp();
      }
    },
  };
}
