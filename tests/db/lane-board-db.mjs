// Mulassa Lane's board, as Pop's (pop-board-db.mjs): only the service role records (after lane-score's replay), a seed scores
// once, the best only rises, a guest needs a name of their own, replays are rate limited, the board and your own place are
// public, and an account takes its runs with it. Its own tables: Pop's board never sees a Lane run.
import assert from 'node:assert/strict';
import { fixture, sql } from '../../supabase/tests/fixture.mjs';
const { db, q, as, player, migrate, uid, at } = await fixture();
const gate = id => q('select public.lane_gate($1)', [id]);
const record = (id, seed, metres, ticks = 1800) => q('select * from public.lane_record($1,$2,$3,$4)', [id, seed, metres, ticks]).then(r => r[0]);
const board = () => q('select * from public.get_lane_board()');
try {
  await migrate();
  const runner = await player('Mar');
  await at('2026-10-20 10:00:00+02'); await as(null, 'service_role');
  // The first result can arrive after offline play. Further runs share one allowance for delivery jitter.
  await record(runner, 20, 12000, 36000);
  await assert.rejects(record(runner, 21, 12900, 36000), /lane_too_soon/, 'two five-minute runs cannot finish together');
  await record(runner, 22, 240, 1800);
  await record(runner, 23, 240, 1800);
  await assert.rejects(record(runner, 24, 240, 1800), /lane_too_soon/, 'short runs share the same 30 seconds');
  await at('2026-10-20 10:05:30+02'); await as(null, 'service_role');
  assert.equal((await record(runner, 21, 12900, 36000)).best, 12900, 'the too-soon seed was rolled back: it fits once the time has passed');
  await assert.rejects(record(runner, 25, 272, 1800), /implausible/, 'above the distance the ramp permits in 15 seconds');
  await assert.rejects(record(runner, 25, 209, 1800), /implausible/, 'below 14 metres per second');
  await at('2026-10-20 11:00:00+02'); await as(null, 'service_role');
  await assert.rejects(record(runner, 25, 50000, 144001), /implausible/, 'over the twenty-minute cap even after idle time');
  await assert.rejects(record(runner, 25, 103823, 144000), /implausible/, 'one metre above the v5 bound');
  await record(runner, 25, 103822, 144000);
  await assert.rejects(record(runner, 26, 50000, 144000), /lane_too_soon/, 'idle time cannot fund two full runs');
  await db.exec('reset role'); await q('delete from auth.users where id=$1', [runner]);
  await at('2026-10-20 10:00:00+02');

  const ana = await player('Ana'), biel = await player('Biel', { verified: true }), seed = await player('Llavor', { seed: true });
  const nameless = await player(null);

  await as(ana); await assert.rejects(gate(ana), /permission denied/, 'a player cannot open the gate');
  await assert.rejects(record(ana, 1, 999), /permission denied/, 'nor record a score');
  await as(null, 'anon'); await assert.rejects(record(ana, 1, 999), /permission denied/);
  await assert.rejects(q('select * from leaderboard_private.lane_best'), /permission denied/);

  await as(null, 'service_role');
  await assert.rejects(gate(uid()), /leaderboard_auth_required/, 'an unknown account');
  await assert.rejects(gate(nameless), /lane_profile_required/, 'a guest without a name');
  await gate(ana);
  assert.deepEqual(await record(ana, 7, 240), { best: 240, improved: true, position: 1 });
  await assert.rejects(record(ana, 7, 250), /lane_seed_used/, 'a seed scores once');
  assert.deepEqual(await record(ana, 8, 220), { best: 240, improved: false, position: 1 }, 'a worse run keeps the best');
  await assert.rejects(record(ana, 9, -1), /implausible/, 'no negative metres');
  assert.deepEqual(await record(biel, 7, 260), { best: 260, improved: true, position: 1 }, 'the same seed for someone else');
  await record(seed, 1, 5000, 24000);
  await at('2026-10-20 10:00:30+02'); await as(null, 'service_role');
  assert.equal((await record(ana, 10, 260)).position, 1, 'a tie shares the place; seed profiles are not on the board');
  assert.equal((await record(ana, 11, 260)).improved, false, 'a tie with the same player keeps the first run');

  for (let i = 0; i < 11; i++) await gate(biel);
  await gate(biel);
  await assert.rejects(gate(biel), /lane_rate_limited/, 'the 13th replay in a minute waits');
  await at('2026-10-20 10:02:00+02'); await as(null, 'service_role'); await gate(biel);

  await as(null, 'anon');
  const rows = await board();
  assert.deepEqual(rows.map(r => [r.alias, r.score, Number(r.position), r.is_self]), [['Biel', 260, 1, false], ['Ana', 260, 1, false]], 'the earlier best first');
  assert.deepEqual(Object.keys(rows[0]).sort(), ['alias', 'badge_id', 'is_self', 'position', 'public_id', 'released', 'score', 'total', 'verified']);
  assert.deepEqual(rows.map(r => r.verified), [true, false], 'a confirmed address shows, a guest does not');
  assert.deepEqual(await q('select * from public.get_pop_board()'), [], 'Lane runs stay off Pop\'s board');
  const card = (await q('select * from public.get_lane_player($1)', [rows[1].public_id]))[0];
  assert.deepEqual([card.alias, card.best, Number(card.position), Number(card.runs), card.average, card.verified], ['Ana', 260, 1, 4, 245, false], 'Ana: 240, 220, 260, 260');
  assert.deepEqual(await q('select * from public.get_lane_player($1)', ['00000000-0000-4000-8000-000000000000']), [], 'an unknown id');
  await as(ana);
  assert.equal((await board()).find(r => r.alias === 'Ana').is_self, true);
  assert.deepEqual((await q('select * from public.my_lane()')).map(r => [r.score, Number(r.position)]), [[260, 1]]);
  await as(nameless); assert.deepEqual(await q('select * from public.my_lane()'), []);

  await db.exec('reset role'); await q('delete from auth.users where id=$1', [ana]);
  await as(null, 'anon');
  assert.deepEqual((await board()).map(r => r.alias), ['Biel'], 'deleting the account deletes its runs');
  console.log('lane board ok');
} finally { await db.close(); }

// A project that applied 202612010001 as first committed (no played_until) with bests on it: the next migration adds the
// column from each player's last accepted run, and the clock then counts from there.
{
  const { db, q, player, migrate, at, as } = await fixture();
  try {
    await migrate({ exclude: ['202612020001_lane_played_until.sql', '202612030001_lane_speed_v5.sql'] });
    const old = await player('Vell');
    await q("insert into leaderboard_private.lane_runs (user_id, seed, score, ticks, created_at) values ($1, 1, 400, 1800, '2026-10-20 09:58:00+02')", [old]);
    await q("insert into leaderboard_private.lane_best (user_id, score, achieved_at) values ($1, 400, '2026-10-20 09:58:00+02')", [old]);
    await db.exec('reset role'); await db.exec(sql('202612020001_lane_played_until.sql'));
    await db.exec(sql('202612020001_lane_played_until.sql')); // again: a no-op
    assert.equal((await q('select played_until from leaderboard_private.lane_best where user_id=$1', [old]))[0].played_until.toISOString(),
      '2026-10-20T07:58:00.000Z', 'backfilled from the last accepted run');
    assert.deepEqual((await q("select is_nullable from information_schema.columns where table_name='lane_best' and column_name='played_until'"))
      .map(r => r.is_nullable), ['NO']);
    await at('2026-10-20 10:00:00+02'); await as(null, 'service_role');
    await assert.rejects(q('select * from public.lane_record($1,2,13000,36000)', [old]), /lane_too_soon/, 'five minutes after a run two minutes ago');
    assert.equal((await q('select * from public.lane_record($1,2,500,1800)', [old]))[0].best, 500, 'a short run fits');
    await db.exec('reset role');
    await db.exec(sql('202612030001_lane_speed_v5.sql'));
    await db.exec(sql('202612030001_lane_speed_v5.sql'));
    assert.equal((await q('select score from leaderboard_private.lane_best where user_id=$1', [old]))[0].score, 500);
    console.log('lane board upgrade ok');
  } finally { await db.close(); }
}
