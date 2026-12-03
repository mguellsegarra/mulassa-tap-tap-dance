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
- The hit box (`rules.js` `HIT_ARC`, `HIT_BACK`, `HIT_X`): a figure hits from 1.6 m ahead of her middle to 0.6 m behind it,
  within 1.35 m across. The rear grace (owner, 2 Dec 2026): a figure more than 0.6 m past her middle is passed, so sliding into
  its lane never hits it (it was 1.6 m, and late side hits were a third to a half of a model player's crashes, often with no
  body touching). Head-on hits were unchanged in v4. The late acceleration below is `RUN_VERSION` 5.

## Rows

Owner's pick (1 Dec 2026) from three independent analyses (Neon, Fable, Astra), all in `rules.js`:

- **Phrases**: a run is phrases of 3–6 rows on a beat (`beatAt`: 1.15 s at the start, .62 s at 30 s, never under .5 s), each
  after two beats of clear road and ending on a speed bump (a zebra crossing every fourth). Beats go ×1.12, ×1, ×.9 in a cycle
  of four whose fourth is a set piece. Chunks (`CHUNKS`) are written (staircase, back-and-forth, slalom, feint, zigzag) or
  procedural (`passeig`), mirrored at random, never the same twice running.
- **The cast by metres**: Nans only up to 200 m; the Gegantons from 200 m (solo in `vaiven`/`stroll` and as the `passadis`
  corridor set piece); the Gegants from 500 m (solo in the giant pool and as the `porta` / `cercavila` set pieces, the latter from 900 m).
- **Variety**: Nans and lone giants from shuffle bags; no Nan comes back within `KEEP` (7) draws, across refills too.
- **Fairness**: from every lane free in the row before, a free lane is within reach (`REACT` .22 s to see and decide, `MOVE`
  .24 s a lane, never earlier than a Nan's head comes over the horizon). A row that fails is mirrored, else it opens a lane.
  Above 48 m/s this repair still uses the warning at 48 m/s. The real warning keeps shrinking, so the road keeps its obstacles
  even once the player can no longer change lanes on reaction alone.
- **Speed** eases up to 40 m/s at 60 s (it was 26 s): the warning at 40 m/s is ~.6 s, so the difficulty comes from the phrases.
  Then it creeps up 0.05 m/s each second to 48 m/s at 220 s. The owner chose variant B on 3 Dec 2026 after the records study
  found long runs on the old plateau. From 220 s the speed gains 0.10 m/s each second (56 m/s at 5 min, 86 at 10 min,
  146 at the 20-minute simulation cap). The phrase catalogue and beat rules are the same. The music tempo holds at the value it reaches at 48 m/s.
- Model players (`play.mjs` in the analysis, reaction .20/.28/.36/.45 s) have medians of ~157/71/52/41 s, from 30/28/23/20 s
  before. `tests/jocs/lane.mjs` checks the bags, the cast's metres, no dead ends and the bumps.

### Records study (3 Dec 2026)

`mulassa-launch-1.5.0/records-study/study.mjs`, 2,000 seeds per setting, 1% missed lane changes and variable reaction
times around the listed mean. Output is in `records-study/v5/`; scores are metres.

| Mean reaction | p50 | p99 | Max |
| --- | ---: | ---: | ---: |
| 0.20 s | 3,628 | 19,611 | 23,588 |
| 0.25 s | 2,554 | 11,428 | 15,352 |
| 0.30 s | 1,412 | 4,646 | 7,341 |

The perfect-information control (10 seeds, zero delay and no misses) still reaches the technical cap on every seed:
103,822 m, up from 55,801 m in v4. The model's variable delays allow occasional reactions well below the mean, so the human
sample maxima can exceed estimates based on a fixed reaction time.

## Epics (not in the rules)

The Alcaldessa and the former mayor are Nans of the run shown as them: `epics.js`, called by `road.js` when it shows a Nan,
picks on its own dice (`seeded(seed ^ 0xA1CA1DE5)`), so a seed always shows the same ones and the rules, the server's replay
and a log's metres never depend on them. Tuning them needs no `RUN_VERSION` bump. Same hitbox as a Nan; the end sheet names
what she saw (`road.get(culprit).kind`). Dev: `?egg=<kind>` or `?alcaldessa` shows every Nan as that one.
`RUN_VERSION` 3 (2 Dec 2026) took them out of `rules.js` (v2 rolled them in the rows); Lane was not on `main` yet; v4, the rear grace, the same day.

The ramp, the owner's B-3500 (2 Dec 2026, study in `mulassa-launch-1.5.0/lane-alcaldessa.md`): from `from` m, share of the
Nans and rest between two of the same go linearly in `((m - from) / (3500 - from)) ** 1.2` to their values at 3,500 m; one not
met yet is sure on the next Nan past `sure`; two different ones keep 150 → 80 m apart. The runner covers at most the 78.6 m road span while a walking figure crosses
it. Each epic rests at least 110 m, so `road.js` only needs one pooled view of each.

| | from | share | rest | sure by |
| --- | ---: | --- | --- | ---: |
| Alcaldessa | 1,200 m | 5% → 45% | 500 → 110 m | 2,000 m |
| Former mayor | 800 m | 4% → 25% | 600 → 150 m | 1,600 m |

Simulated (2,000 seeds, rules at 120 Hz, standing aside to 8 km; 2 Dec 2026): the Alcaldessa reaches her first at p10/p50/p90
1,307/1,536/1,947 m (max 2,250), 92.2% by 2 km; the former mayor 905/1,196/1,672 m (max 1,894), 99.4% by 1,800 m. Share of
obstacles, Alcaldessa / former mayor: 3.4% / 1.6% at 1,200–1,500 m, 4.8% / 3.7% at 2–3 km, 9.8% / 5.3% at 3–4.5 km, 11.5% /
5.4% past 4.5 km. Max alive 1 each, shortest rest 110 / 150 m, closest pair 80 m. The autoplay bot (1,000 seeds, cap 240 s,
p50 2,665 m) sees the Alcaldessa in 95% of runs and crashes into her in 9.3% (10.5% of runs past 2 km, 15.1% past 3 km); the
former mayor 98% / 5.4%. `tests/jocs/lane-epics.mjs` checks the seed, the ramp, the guarantees, the rests and the rules untouched.

## Server

- `supabase/functions/lane-score`: Auth first (a guest or a confirmed address), the body capped at 128 KB, `lane_gate`
  (a name of one's own, 12 replays a minute), then `verify.js` replays the log with `sim/` (copies of `run.js` and
  `rules.js`: `node tools/jocs/lane-sim.mjs`; `tests/jocs/lane-replay.mjs` fails until they match) and `lane_record` keeps the
  metres the replay reached. A seed scores once per player. The database checks 1–144,000 ticks (120 ticks/s for
  up to 20 minutes). The lower bound is the whole metres at 14 m/s. The upper bound is the integral of the v5 speed
  through those ticks plus the worst-case right-endpoint sampling excess `(endSpeed - 14) / 120` and 1 mm for floating-point
  drift, rounded down. Replay checks the exact distance.
- Each account has a play clock. Its first accepted run sets the clock to receipt time, so an offline run can count.
  Each subsequent acceptance advances it by that run’s duration, or to receipt time if later. A finish more than
  30 seconds ahead is refused as `lane_too_soon`. This allowance absorbs submission delays and is shared across runs. Lower scores and ties
  count too. The profile lock serializes the check and write. A refusal rolls back the run, best and clock together.
- Migration `202612010001_lane_board.sql`: `lane_best`, `lane_runs`, `lane_attempts`, as Pop's tables, and the RPCs
  `lane_gate`, `lane_record` (service role only), `get_lane_board`, `get_lane_player`, `my_lane`. An account's deletion takes
  its rows (cascade). `202612020001_lane_played_until.sql` adds `lane_best.played_until` (backfilled from the last accepted
  run) and replaces `lane_record` with the play clock and the plausibility checks; the first file stays as committed, in case
  a project applied it. `202612030001_lane_speed_v5.sql` updates the distance bound in `lane_record`.
  Deploy the migration, then the v5 `lane-score` function, then Pages. While clients update, the v5 function refuses v4
  submissions with `version`. `tests/db/lane-board-db.mjs` covers the migration chain.
- Known limit, as Pop's: the seed is the page's, so a bot built from `sim/` can play any seed perfectly. The clock limits how fast
  one account can publish those runs. A single valid automated run can still rank. There is no daily count cap:
  short runs played in real time have a legitimate cadence.

## Client

The board UI, its service and mock, and ⚙ are the games' own, shared with Pop: `src/jocs/ranking/` (`ui.js`, `service.js`,
`mock.js`, `board-pages.js`) and `src/jocs/settings.js`, each game binding them with its name and particulars
(`src/jocs/games/lane/account.js`, `ranking.js`, `ranking-mock.js`, `settings.js`). A nameless player is sent to
mulassa.cat's `/#nom-lane` if the ⚙ chunk fails (src/ui/sheets-setup.js), and comes back to `/jocs/lane/`.

The scoring function returns HTTP 422 with `implausible` when the metres cannot come from the run's ticks (or the ticks
exceed 20 minutes); the shared ranking client forgets that pending run on both submission and home sync. A run that
arrives sooner than the play clock allows (more than 30 s of play outstanding) gets HTTP 429 `lane_too_soon`: it is not in
the client's refused set, so the run stays pending and goes again on the next sync.
