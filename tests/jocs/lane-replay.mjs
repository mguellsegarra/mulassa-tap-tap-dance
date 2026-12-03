// The ranking's guarantee: the server replays a Mulassa Lane run with the page's very simulation and records only the metres
// that replay reaches. A real run passes; changed metres, a move shifted, added or dropped, an unknown version do not.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANE_SIM } from '../../tools/jocs/lane-sim.mjs';
import { createRun, RUN_VERSION, TICKS_PER_S, MAX_RUN_S } from '../../src/jocs/games/lane/run.js';
import { botMove } from '../../src/jocs/games/lane/autoplay.js';
import { verifyRun, MAX_TICKS } from '../../supabase/functions/lane-score/verify.js';

for (const f of LANE_SIM) {
  const page = readFileSync(new URL(`../../src/jocs/games/lane/${f}`, import.meta.url), 'utf8');
  const server = readFileSync(new URL(`../../supabase/functions/lane-score/sim/${f}`, import.meta.url), 'utf8');
  assert.equal(server, page, `${f}: the server's copy differs; run node tools/jocs/lane-sim.mjs`);
}
assert.equal(MAX_TICKS, MAX_RUN_S * TICKS_PER_S, 'the server takes the longest run the page can play');

// a run as the page plays it: uneven frames, the bot's moves between them, a slip now and then
function play(seed, rnd = seeded(seed)) {
  const run = createRun({ seed });
  let clock = 0;
  while (!run.game.over) {
    clock += rnd() < .05 ? .05 : 1 / 60 + (rnd() - .5) * .006;
    const d = rnd() < .004 ? (rnd() < .5 ? -1 : 1) : botMove(run.game, run.lane);
    if (d) run.move(d);
    run.until(Math.floor(clock * TICKS_PER_S));
  }
  return { v: RUN_VERSION, seed, ticks: run.ticks, moves: [...run.log], metres: run.metres };
}
function seeded(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let long = null;
for (const seed of [1, 7, 42, 99, 2026, 4294967295]) {
  const body = play(seed);
  assert.deepEqual(verifyRun(body), { ok: true, seed, metres: body.metres, ticks: body.ticks }, `seed ${seed}: the page's run passes`);
  if (!long || body.moves.length > long.moves.length) long = body;
}
assert(long.moves.length >= 6 && long.metres > 50, 'a run with moves to tamper with');

const no = (body, error, why) => assert.equal(verifyRun(body).error, error, why);
const moves = long.moves;
no({ ...long, metres: long.metres + 1 }, 'mismatch', 'a metre more');
no({ ...long, ticks: long.ticks - 1 }, 'mismatch', 'a run that ended a tick earlier');
no({ ...long, moves: moves.slice(2) }, 'mismatch', 'the first move dropped'); // the last one may not change the end
no({ ...long, moves: [...moves.slice(0, 2), ...moves.slice(0, 2), ...moves.slice(2)] }, 'mismatch', 'a move repeated at once: it goes nowhere or a lane further');
no({ ...long, moves: moves.map((m, i) => (i % 2 ? m : m + TICKS_PER_S / 2)) }, 'mismatch', 'every move half a second late: another run'); // a tick late may still be the same run, and passes
no({ ...long, moves: [...moves, long.ticks, 1] }, 'mismatch', 'a move after the end');
no({ ...long, moves: moves.map((m, i) => (i === 1 ? 2 : m)) }, 'invalid', 'a direction that is not one');
no({ ...long, moves: [5, 1, 4, 1] }, 'invalid', 'moves out of order');
no({ ...long, v: RUN_VERSION + 1 }, 'version');
no({ ...long, v: 2 }, 'version'); // a run from before the epics left the rules (epics.js): its rows were others
no({ ...long, v: 3 }, 'version'); // a run from before the rear grace (rules.js HIT_BACK): a late slide hit then
no({ ...long, seed: -1 }, 'invalid');
no({ ...long, seed: 2 ** 32 }, 'invalid');
no({ ...long, ticks: MAX_TICKS + 1 }, 'invalid');
no({ ...long, metres: 1.5 }, 'invalid');
no(null, 'invalid');
console.log('lane replay: page and server agree; tampered runs refused');
