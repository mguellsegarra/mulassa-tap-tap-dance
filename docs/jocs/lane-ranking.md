# Mulassa Lane: public all-time board (1.5.0)

Owner's decision (1 Dec 2026): Lane ships in 1.5.0 with a board and ⚙ as Pop's. It follows Pop's design (`pop-ranking.md`):
one all-time board, each player's best, mulassa.cat's profiles, guest sessions and captcha. The score is the run's metres;
there are no levels.

## Deterministic run

- `src/jocs/games/lane/run.js` steps `rules.js` on a fixed clock of 120 ticks per second; her slide into her lane is part of
  the run (the hit depends on where she is). The rows come from `seeded(seed)` (mulberry32), the seed a random uint32 the page
  picks. The log is the lane changes only, `[tick, dir]` pairs (dir 0 left, 1 right); a change that goes nowhere is never logged.
- A run ends at its first hit, or on its own at `MAX_RUN_S` (20 min) or `MAX_RUN_MOVES` (8000), under the server's limits.
- `RUN_VERSION` goes up whenever a change in `run.js` or `rules.js` changes what a log scores (the speed curve, the rows, the
  hit box). The server then refuses older runs (`version`), and a run kept on a device from before is replaced.

## Rows

Owner's pick (1 Dec 2026) from three independent analyses (Neon, Fable, Astra), all in `rules.js`:

- **Phrases**: a run is phrases of 3–6 rows on a beat (`beatAt`: 1.15 s at the start, .62 s at 30 s, never under .5 s), each
  after two beats of clear road and ending on a speed bump (a zebra crossing every fourth). Beats go ×1.12, ×1, ×.9 in a cycle
  of four whose fourth is a set piece. Chunks (`CHUNKS`) are written (staircase, back-and-forth, slalom, feint, zigzag) or
  procedural (`passeig`), mirrored at random, never the same twice running.
- **The cast by metres**: Nans only up to 200 m; the Gegantons from 200 m, first as a corridor (`passadis`); the Gegants from
  500 m, first as a gate (`porta`) and then as set pieces only; the cercavila from 900 m.
- **Variety**: Nans and lone giants from shuffle bags; no Nan comes back within `KEEP` (7) draws, across refills too.
- **Fairness**: from every lane free in the row before, a free lane is within reach (`REACT` .22 s to see and decide, `MOVE`
  .24 s a lane, never earlier than a Nan's head comes over the horizon). A row that fails is mirrored, else it opens a lane.
- **Speed** eases up to 40 m/s at 60 s (it was 26 s): the warning at 40 m/s is ~.6 s, so the difficulty comes from the phrases.
  Then it creeps up .05 m/s a second to 48 m/s (owner, 1 Dec 2026), so a long run never settles.
- Model players (`play.mjs` in the analysis, reaction .20/.28/.36/.45 s) have medians of ~157/71/52/41 s, from 30/28/23/20 s
  before. `tests/jocs/lane.mjs` checks the bags, the cast's metres, no dead ends and the bumps.

## Server

- `supabase/functions/lane-score`: Auth first (a guest or a confirmed address), the body capped at 128 KB, `lane_gate`
  (a name of one's own, 12 replays a minute), then `verify.js` replays the log with `sim/` (copies of `run.js` and
  `rules.js`: `node tools/jocs/lane-sim.mjs`; `tests/jocs/lane-replay.mjs` fails until they match) and `lane_record` keeps the
  metres the replay reached. A seed scores once per player.
- Migration `202612010001_lane_board.sql`: `lane_best`, `lane_runs`, `lane_attempts`, as Pop's tables, and the RPCs
  `lane_gate`, `lane_record` (service role only), `get_lane_board`, `get_lane_player`, `my_lane`. An account's deletion takes
  its rows (cascade). `tests/db/lane-board-db.mjs`.
- Known limit, as Pop's: the seed is the page's, so a bot built from `sim/` can play any seed perfectly. Pop flags taps
  faster than a person (`implausible`); Lane has no such check yet.

## Client

The board UI, its service and mock, and ⚙ are the games' own, shared with Pop: `src/jocs/ranking/` (`ui.js`, `service.js`,
`mock.js`, `board-pages.js`) and `src/jocs/settings.js`, each game binding them with its name and particulars
(`src/jocs/games/lane/account.js`, `ranking.js`, `ranking-mock.js`, `settings.js`). A nameless player is sent to
mulassa.cat's `/#nom-lane` if the ⚙ chunk fails (src/ui/sheets-setup.js), and comes back to `/jocs/lane/`.
