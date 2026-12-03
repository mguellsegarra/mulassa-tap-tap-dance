// Lane's epics (epics.js): the page shows some of the run's Nans as the Alcaldessa or the former mayor, on dice of their own, so
// the replayed rules never see them. Each seed shows the same ones; they ramp up with the metres, rest between two, are sure
// by their `sure` metres, and never two of one alive at once (road.js keeps one of each).
import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, step, seeded, KINDS } from '../../src/jocs/games/lane/rules.js';
import { createEpics, EPICS, GAP } from '../../src/jocs/games/lane/epics.js';

const KS = EPICS.map(e => e.kind), SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 3);

// a run to `metres` standing aside: every non-flat spawn [kind, lane, m], and the epics shown with their metres
function road(seed, metres, withEpics = true) {
  const run = newRun(seeded(seed)), pick = createEpics(seed), layout = [], shown = [], live = new Map();
  let maxAlive = 0;
  while (run.distance < metres) {
    for (const e of step(run, 1 / 120, 99)) {
      if (e.type !== 'spawn' || e.thing.flat) continue;
      layout.push([e.thing.kind, e.thing.lane, Math.round(run.distance)]);
      const k = withEpics && KINDS.includes(e.thing.kind) ? pick(run.distance) : null;
      if (k) { shown.push({ k, m: run.distance }); live.set(e.thing, k); }
    }
    for (const k of KS) maxAlive = Math.max(maxAlive, run.things.filter(t => live.get(t) === k).length);
  }
  return { layout, shown, maxAlive };
}
const runs = SEEDS.map(seed => road(seed, 4500));

test('the rules never send an epic, and showing them leaves the road as it was', () => {
  for (const [i, seed] of SEEDS.slice(0, 8).entries()) {
    const bare = road(seed, 3000, false).layout;
    assert(!bare.some(([k]) => KS.includes(k)), `seed ${seed}: an epic from the rules`);
    assert.deepEqual(road(seed, 3000).layout, bare, `seed ${seed}: the epics changed the rows`);
    assert(runs[i].shown.length, `seed ${seed}: shows some`);
  }
});

test('one seed, the same epics; another seed, others', () => {
  const again = road(SEEDS[0], 4500).shown;
  assert.deepEqual(again, runs[0].shown);
  assert.notDeepEqual(runs[1].shown, runs[0].shown);
});

test('never before their metres, sure by `sure`, resting between two, never two close, one of each alive', () => {
  for (const [i, { shown, maxAlive }] of runs.entries()) {
    for (const { kind, from, rest, sure } of EPICS) {
      const at = shown.filter(s => s.k === kind).map(s => s.m);
      assert(at[0] >= from, `seed ${SEEDS[i]}: ${kind} at ${Math.round(at[0])} m`);
      assert(at[0] <= sure + GAP[0] + 100, `seed ${SEEDS[i]}: ${kind} first at ${Math.round(at[0])} m, sure by ${sure}`);
      at.forEach((m, j) => j && assert(m - at[j - 1] >= rest[1], `seed ${SEEDS[i]}: ${kind} twice within ${Math.round(m - at[j - 1])} m`));
    }
    shown.forEach((s, j) => j && s.k !== shown[j - 1].k && assert(s.m - shown[j - 1].m >= GAP[1], `seed ${SEEDS[i]}: two epics close`));
    assert.equal(maxAlive, 1, `seed ${SEEDS[i]}: never two of one on the road`);
  }
});

test('the further she goes, the more of them', () => {
  const share = (a, b) => runs.reduce((n, r) => n + r.shown.filter(s => s.k === 'alcaldessa' && s.m >= a && s.m < b).length, 0) / (b - a);
  assert(share(3000, 4500) > 2 * share(1200, 2500), `per metre: ${share(1200, 2500)} early, ${share(3000, 4500)} late`);
});
