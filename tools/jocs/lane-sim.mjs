// Copies Mulassa Lane's simulation into the lane-score Edge Function: the server replays a run with these very files.
// Run after changing either (tests/jocs/lane-replay.mjs fails until the copies match). Usage: node tools/jocs/lane-sim.mjs
import { copyFileSync } from 'node:fs';
export const LANE_SIM = ['run.js', 'rules.js'];
const from = new URL('../../src/jocs/games/lane/', import.meta.url), to = new URL('../../supabase/functions/lane-score/sim/', import.meta.url);
if (import.meta.url === `file://${process.argv[1]}`) for (const f of LANE_SIM) copyFileSync(new URL(f, from), new URL(f, to));
