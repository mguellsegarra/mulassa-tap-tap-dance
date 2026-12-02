import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, step, speedAt, KINDS, KEEP, REACT, MOVE, PLAYER_AT, GEGANTONS_FROM, GEGANTS_FROM } from '../../src/jocs/games/lane/rules.js';
import { EGGS, EGG_GAP, CLAVAGUERA, CLAVAGUERA_FROM, CLAVAGUERA_REST, LANES } from '../../src/jocs/games/lane/rules.js';

// a repeatable run: the same rows every time
const seeded = seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('the speed eases up to 40 m/s at 60 s, then creeps up to 48 and stays there', () => {
  let last = 0;
  for (let t = 0; t <= 400; t += .5) {
    const v = speedAt(t);
    assert(v >= last && v <= 48, `${v} m/s at ${t} s`);
    last = v;
  }
  assert.equal(speedAt(60), 40);
  assert(speedAt(120) > 42 && speedAt(120) < 44, 'a long run keeps getting faster, slowly');
  assert.equal(speedAt(400), 48);
  assert(speedAt(45) < 38, 'still climbing at 45 s: the difficulty comes from the phrases, not the speed (owner, 1 Dec 2026)');
});

// one thing alone on the road, straight at her: the bump events it gives as she runs over it
function bumpsOver(kind) {
  const run = newRun(seeded(1));
  run.things.push({ kind, lane: 1, wide: false, flat: true, across: true, d: 20 });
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
    if (things.length) out.push({ t: run.elapsed, m: run.distance, speed: run.speed, figures, bump: things.some(t => t.across), covers: things.filter(t => t.kind === CLAVAGUERA),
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

test('the epics: a long run\'s easter eggs, never early, never twice close, never two close, and they do come', () => {
  for (const { kind, from, rest } of EGGS) {
    let seen = 0;
    for (const seed of SEEDS) {
      const at = rows(seed, 150).filter(r => r.figures.some(f => f.kind === kind)).map(r => r.m);
      at.forEach((m, i) => { assert(m >= from, `${kind} seed ${seed}: at ${Math.round(m)} m`); if (i) assert(m - at[i - 1] >= rest * .99, `${kind} seed ${seed}: twice within ${rest} m`); });
      seen += at.length;
    }
    assert(seen >= SEEDS.length / 2, `${kind}: ${seen} in ${SEEDS.length} runs of 150 s: comes now and then`);
  }
  for (const seed of SEEDS) {
    const at = rows(seed, 150).filter(r => r.figures.some(f => EGGS.some(e => e.kind === f.kind))).map(r => r.m);
    at.forEach((m, i) => { if (i) assert(m - at[i - 1] >= EGG_GAP * .99, `seed ${seed}: two epics within ${EGG_GAP} m`); });
  }
});

test('the sewer cover: from its metres, never two close, on a lane the row leaves free; it trips her only in its lane', () => {
  let seen = 0;
  for (const seed of SEEDS) {
    const at = rows(seed, 120).filter(r => r.covers.length);
    at.forEach((r, i) => {
      assert(r.m >= CLAVAGUERA_FROM, `seed ${seed}: a cover at ${Math.round(r.m)} m`);
      if (i) assert(r.m - at[i - 1].m >= CLAVAGUERA_REST * .99, `seed ${seed}: two covers within ${CLAVAGUERA_REST} m`);
      for (const c of r.covers) assert(!r.closed.has(c.lane), `seed ${seed}: a cover under a figure`);
    });
    seen += at.length;
  }
  assert(seen >= SEEDS.length, `${seen} covers in ${SEEDS.length} runs of 120 s`);
  for (const [x, trips] of [[LANES[0], true], [LANES[2], false]]) {
    const run = newRun(() => .5), cover = { kind: CLAVAGUERA, lane: 0, wide: false, flat: true, d: 20 };
    run.things.push(cover);
    const got = [];
    for (let i = 0; i < 200 && !cover.done; i++) got.push(...step(run, 1 / 60, x));
    assert(cover.done, 'it passes her');
    assert.equal(got.some(e => e.type === 'bump' && e.thing === cover), trips, `at x ${x}: ${trips ? 'trips' : 'never trips'}`);
    assert(!got.some(e => e.type === 'hit' && e.thing === cover), 'a cover never kills');
  }
});
