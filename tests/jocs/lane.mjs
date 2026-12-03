import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, step, speedAt, KINDS, KEEP, REACT, MOVE, PLAYER_AT, GEGANTONS_FROM, GEGANTS_FROM, LANES, HIT_ARC, HIT_BACK, HIT_X } from '../../src/jocs/games/lane/rules.js';
import { createRun } from '../../src/jocs/games/lane/run.js';

// a repeatable run: the same rows every time
const seeded = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('v5 follows the old curve through 220 s, then climbs by 0.10 m/s each second', () => {
  for (let t = 0; t <= 220; t += .25) {
    const old = Math.min(48, 40 - 26 * (1 - Math.min(1, t / 60)) ** 1.3 + .05 * Math.max(0, t - 60));
    assert.equal(speedAt(t), old);
  }
  for (const [t, expected] of [[219.99, 47.9995], [220, 48], [220.01, 48.001], [300, 56], [600, 86], [1200, 146]]) {
    assert(Math.abs(speedAt(t) - expected) < 1e-9, `speed at ${t} s`);
  }
});

test('at the cap speed a head-on hit cannot tunnel past the runner in one tick', () => {
  const run = newRun(seeded(1));
  run.elapsed = 1200 - 1 / 120;
  run.things.push({ kind: 'catala', lane: 1, wide: false, d: PLAYER_AT + HIT_ARC });
  assert(step(run, 1 / 120, 0).some(e => e.type === 'hit'));
});

// one thing alone on the road, straight at her: the bump events it gives as she runs over it
function bumpsOver(kind) {
  const run = newRun(seeded(1));
  run.things.push({ kind, lane: 1, wide: false, flat: true, d: 20 });
  run.nextGap = Infinity; // no rows
  let bumps = 0;
  for (let i = 0; i < 300; i++) bumps += step(run, 1 / 100, 0).filter(e => e.type === 'bump').length;
  assert(!run.over, `${kind}: a bump never ends the run`);
  return bumps;
}

test('she hops on each rubber band of a zebra crossing, once on the others', () => {
  assert.equal(bumpsOver('pas'), 2);
  assert.equal(bumpsOver('banda'), 1);
  assert.equal(bumpsOver('ressalt'), 1);
});

test('no row closes all three lanes', () => {
  for (const seed of [1, 7, 42, 1234]) {
    const run = newRun(seeded(seed));
    for (let i = 0; i < 90 * 60; i++) { // a minute and a half, standing aside: nothing can hit her at x 99
      const closed = new Set(); // a step spawns one row at most
      for (const e of step(run, 1 / 60, 99)) if (e.type === 'spawn' && !e.thing.flat) {
        closed.add(e.thing.lane);
        if (e.thing.wide) closed.add(e.thing.lane + 1);
      }
      assert(closed.size < 3, `seed ${seed}, ${(i / 60).toFixed(1)} s: lanes ${[...closed]} closed at once`);
    }
  }
});

// The rows of a run as she meets them: each spawn's time, kind, the lanes it closes, its metres, grouped by the step that
// spawned them (a step spawns one row at most), standing aside so nothing ends the run.
function rows(seed, seconds) {
  const run = newRun(seeded(seed)), out = [];
  for (let i = 0; i < seconds * 60; i++) {
    const things = step(run, 1 / 60, 99).filter(e => e.type === 'spawn').map(e => e.thing);
    const figures = things.filter(t => !t.flat);
    if (things.length) out.push({ t: run.elapsed, m: run.distance, speed: run.speed, figures, bump: things.some(t => t.flat),
      closed: new Set(figures.flatMap(f => (f.wide ? [f.lane, f.lane + 1] : [f.lane]))) });
  }
  return out;
}
const SEEDS = [1, 7, 42, 99, 1234, 2026, 31337, 4242];

test('no Nan comes again before KEEP others, and no row repeats the kinds of the one before', () => {
  for (const seed of SEEDS) {
    const all = rows(seed, 150), nans = all.flatMap(r => r.figures.map(f => f.kind)).filter(k => KINDS.includes(k));
    nans.forEach((k, i) => assert(!nans.slice(Math.max(0, i - KEEP), i).includes(k), `seed ${seed}: ${k} back after fewer than ${KEEP}`));
    assert.equal(new Set(nans.slice(0, 10)).size, 10, `seed ${seed}: the first ten Nans are all ten`);
    for (let i = 1; i < all.length; i++) {
      const kinds = r => r.figures.map(f => f.kind).sort().join();
      if (all[i].figures.length && all[i - 1].figures.length) assert.notEqual(kinds(all[i]), kinds(all[i - 1]), `seed ${seed}: the same row twice at ${all[i].t.toFixed(1)} s`);
    }
  }
});

test('the cast enters by metres, and the wide Gegants are a set piece, never twice running', () => {
  for (const seed of SEEDS) {
    const all = rows(seed, 150);
    for (const r of all) for (const f of r.figures) {
      if (['lladrefaves', 'gegantona'].includes(f.kind)) assert(r.m >= GEGANTONS_FROM, `seed ${seed}: a Gegantó at ${r.m.toFixed(0)} m`);
      if (['gegant', 'geganta', 'gegants'].includes(f.kind)) assert(r.m >= GEGANTS_FROM, `seed ${seed}: a Gegant at ${r.m.toFixed(0)} m`);
    }
    const wide = all.filter(r => r.figures.some(f => f.wide));
    assert(wide.length / all.length < .15, `seed ${seed}: the pair is ${(100 * wide.length / all.length).toFixed(0)}% of rows`);
    for (let i = 1; i < all.length; i++) assert(!(all[i].figures.some(f => f.wide) && all[i - 1].figures.some(f => f.wide)), `seed ${seed}: the pair twice running`);
  }
});

test('no dead end: from every lane free in the row before, a free lane is within reach', () => {
  for (const seed of SEEDS) {
    const all = rows(seed, 150).filter(r => r.figures.length);
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1], b = all[i], closing = b.speed + 7;
      const time = Math.min(b.t - a.t, (27 - PLAYER_AT) / closing), reach = Math.min(2, Math.floor((time - REACT) / MOVE + 1e-9));
      const was = [0, 1, 2].filter(l => !a.closed.has(l)), now = [0, 1, 2].filter(l => !b.closed.has(l));
      for (const f of was) assert(now.some(l => Math.abs(l - f) <= reach), `seed ${seed}, ${b.t.toFixed(2)} s: from lane ${f} no way out`);
    }
  }
});

test('every phrase ends on a speed bump, in the air between phrases', () => {
  for (const seed of SEEDS) {
    const all = rows(seed, 90), bumps = all.filter(r => r.bump);
    assert(bumps.length > 10, `seed ${seed}: ${bumps.length} bumps`);
    const lone = bumps.filter(r => !r.figures.length).length; // a phrase's last row opened whole to keep a way out: its bump alone
    assert(lone <= bumps.length * .1, `seed ${seed}: ${lone} of ${bumps.length} bumps without their row`);
  }
});

test('no two runs open alike: the first rows differ, and the first set piece does not wait on one metre', () => {
  const masks = seed => rows(seed, 30).filter(r => r.figures.length).slice(0, 12).map(r => [0, 1, 2].map(l => (r.closed.has(l) ? 'x' : '.')).join('')).join(' ');
  assert.equal(new Set(SEEDS.map(masks)).size, SEEDS.length, 'every seed opens with its own rows');
  const corridor = SEEDS.map(seed => rows(seed, 120).find(r => r.figures.some(f => f.kind === 'lladrefaves'))?.m ?? Infinity);
  assert(Math.min(...corridor) > GEGANTONS_FROM + 50, 'the Gegantons never come the moment they unlock');
  assert(Math.max(...corridor.filter(Number.isFinite)) - Math.min(...corridor) > 150, `the first Gegantons at ${corridor.map(Math.round)} m: spread`);
});

// She slides from the middle lane into the left one with a Nan there, `ahead` m in front of her middle when she swipes.
// → whether it ended the run, and where the Nan was (m from her middle, - behind) the first tick she was within HIT_X of it
function slideInto(ahead) {
  const run = createRun({ seed: 1 });
  run.game.nextGap = Infinity; // no rows: the Nan alone
  const nan = { kind: 'catala', lane: 0, wide: false, d: PLAYER_AT + ahead };
  run.game.things.push(nan);
  run.move(-1);
  let at = null;
  while (run.ticks < 60 && !run.game.over) {
    const x = run.x; // the rules check the tick's hit with her x before that tick's slide (run.js)
    run.until(run.ticks + 1);
    if (at === null && Math.abs(x - LANES[0]) < HIT_X) at = nan.d - PLAYER_AT;
  }
  return { hit: run.game.over, at };
}

test('a Nan already past her middle by more than HIT_BACK cannot be hit from the side; one nearer or ahead still is', () => {
  const passed = slideInto(0); // alongside when she swipes: by the time she gets there it is past her
  assert(passed.at < -HIT_BACK && passed.at > -HIT_ARC, `the scenario: ${passed.at} m, inside the old window, past the grace`);
  assert(!passed.hit, `a Nan ${passed.at.toFixed(2)} m behind her middle when she reaches its lane: no crash`);
  for (const ahead of [.5, 1.5, 2.5]) {
    const { hit, at } = slideInto(ahead);
    assert(at > -HIT_BACK && at < HIT_ARC, `the scenario: ${at} m`);
    assert(hit, `a Nan ${at.toFixed(2)} m from her middle when she reaches its lane: a crash`);
  }
});
