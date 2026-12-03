// What lane-score accepts: a Mulassa Lane run the server plays again from its seed and its lane changes, with the page's own
// simulation (sim/, copied by tools/jocs/lane-sim.mjs), so the metres it records are its own and never the player's word.
// Plain JS, for Deno and for the tests (tests/jocs/lane-replay.mjs). docs/jocs/lane-ranking.md.
import { createRun, RUN_VERSION, TICKS_PER_S, MAX_RUN_S, MAX_RUN_MOVES } from './sim/run.js';

import { speedAt } from './sim/rules.js';

export const MAX_BYTES = 128 * 1024; // the body, read before it is parsed
export const MAX_TICKS = MAX_RUN_S * TICKS_PER_S; // a run's cap (run.js): the replay's work is bounded by this
// Cheap precheck. Replay and lane_record check the tighter bound for this run's duration.
const MAX_METRES = Math.floor(speedAt(MAX_RUN_S) * MAX_RUN_S);
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const no = error => ({ ok: false, error });

// body: { v, seed, ticks, moves: [tick, dir, ...], metres } → { ok, seed, metres, ticks } or { ok: false, error }
export function verifyRun(body) {
  if (!body || typeof body !== 'object') return no('invalid');
  const { v, seed, ticks, moves, metres } = body;
  if (v !== RUN_VERSION) return no('version');
  if (!int(seed, 0, 2 ** 32 - 1) || !int(ticks, 1, MAX_TICKS) || !int(metres, 0, MAX_METRES) || !Array.isArray(moves) || moves.length % 2
    || moves.length > MAX_RUN_MOVES * 2) return no('invalid');
  const run = createRun({ seed });
  for (let j = 0, last = 0; j < moves.length; j += 2) {
    const [t, dir] = [moves[j], moves[j + 1]];
    if (!int(t, last, ticks) || (dir !== 0 && dir !== 1)) return no('invalid');
    last = t;
    run.until(t);
    // a move after the end, or one that went nowhere (the page never logs those): not the run that was played
    if (run.game.over || !run.move(dir ? 1 : -1)) return no('mismatch');
  }
  run.until(ticks);
  if (!run.game.over || run.ticks !== ticks || run.metres !== metres) return no('mismatch');
  return { ok: true, seed, metres, ticks };
}
