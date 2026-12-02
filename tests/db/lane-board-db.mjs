// Mulassa Lane's board, as Pop's (pop-board-db.mjs): only the service role records (after lane-score's replay), a seed scores
// once, the best only rises, a guest needs a name of their own, replays are rate limited, the board and your own place are
// public, and an account takes its runs with it. Its own tables: Pop's board never sees a Lane run.
import assert from 'node:assert/strict';
import { fixture } from '../../supabase/tests/fixture.mjs';
const { db, q, as, player, migrate, uid, at } = await fixture();
const gate = id => q('select public.lane_gate($1)', [id]);
const record = (id, seed, metres) => q('select * from public.lane_record($1,$2,$3,$4)', [id, seed, metres, 600]).then(r => r[0]);
const board = () => q('select * from public.get_lane_board()');
try {
  await migrate();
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
  assert.deepEqual(await record(ana, 7, 400), { best: 400, improved: true, position: 1 });
  await assert.rejects(record(ana, 7, 900), /lane_seed_used/, 'a seed scores once');
  assert.deepEqual(await record(ana, 8, 300), { best: 400, improved: false, position: 1 }, 'a worse run keeps the best');
  await assert.rejects(record(ana, 9, -1), /check/, 'no negative metres');
  assert.deepEqual(await record(biel, 7, 550), { best: 550, improved: true, position: 1 }, 'the same seed for someone else');
  await record(seed, 1, 5000);
  await at('2026-10-20 10:00:30+02'); await as(null, 'service_role');
  assert.equal((await record(ana, 10, 550)).position, 1, 'a tie shares the place; seed profiles are not on the board');
  assert.equal((await record(ana, 11, 550)).improved, false, 'a tie with the same player keeps the first run');

  for (let i = 0; i < 11; i++) await gate(biel);
  await gate(biel);
  await assert.rejects(gate(biel), /lane_rate_limited/, 'the 13th replay in a minute waits');
  await at('2026-10-20 10:02:00+02'); await as(null, 'service_role'); await gate(biel);

  await as(null, 'anon');
  const rows = await board();
  assert.deepEqual(rows.map(r => [r.alias, r.score, Number(r.position), r.is_self]), [['Biel', 550, 1, false], ['Ana', 550, 1, false]], 'the earlier best first');
  assert.deepEqual(Object.keys(rows[0]).sort(), ['alias', 'badge_id', 'is_self', 'position', 'public_id', 'released', 'score', 'total', 'verified']);
  assert.deepEqual(rows.map(r => r.verified), [true, false], 'a confirmed address shows, a guest does not');
  assert.deepEqual(await q('select * from public.get_pop_board()'), [], 'Lane runs stay off Pop\'s board');
  const card = (await q('select * from public.get_lane_player($1)', [rows[1].public_id]))[0];
  assert.deepEqual([card.alias, card.best, Number(card.position), Number(card.runs), card.average, card.verified], ['Ana', 550, 1, 4, 450, false], 'Ana: 400, 300, 550, 550');
  assert.deepEqual(await q('select * from public.get_lane_player($1)', ['00000000-0000-4000-8000-000000000000']), [], 'an unknown id');
  await as(ana);
  assert.equal((await board()).find(r => r.alias === 'Ana').is_self, true);
  assert.deepEqual((await q('select * from public.my_lane()')).map(r => [r.score, Number(r.position)]), [[550, 1]]);
  await as(nameless); assert.deepEqual(await q('select * from public.my_lane()'), []);

  await db.exec('reset role'); await q('delete from auth.users where id=$1', [ana]);
  await as(null, 'anon');
  assert.deepEqual((await board()).map(r => r.alias), ['Biel'], 'deleting the account deletes its runs');
  console.log('lane board ok');
} finally { await db.close(); }
