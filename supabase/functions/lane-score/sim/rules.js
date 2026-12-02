// The run, no drawing. The mechanics and their numbers follow playus's Lane Rush (game.playus.club/lane-rush): a drum of
// radius R turns under the Mulassa, so the horizon is a few metres ahead and things come over it with little warning.
// Distances are metres of arc along the drum: `d` is how far ahead of its top a thing is, falling as it comes.
// What comes is laid out in phrases (docs/jocs/lane-ranking.md, «Rows»; the owner's pick of 1 Dec 2026 from three analyses):
// a few rows on a beat, then air and a speed bump; the cast enters by metres; the Nans from a shuffle bag, so none repeats.
export const R = 60;
export const LANES = [-2.3, 0, 2.3];
export const PLAYER_AT = -1.4; // she runs a little on the camera's side of the top
export const SPAWN_AT = 1.15 * R, GONE_AT = -.16 * R; // out of sight behind the drum; behind the camera
const TOWARDS = 7; // m/s: what comes also walks towards her
const HIT_ARC = 1.6, HIT_X = 1.35;

// Speed against the time played: from 14 m/s, easing up to TOP at RAMP s, reached late (owner, 1 Dec 2026): at 40 m/s a Nan
// is over the horizon only ~.6 s before her, so the difficulty grows with the phrases. Then it keeps climbing slowly (CREEP m/s
// a second) up to MAX, so a long run never settles (43 m/s at 2 min, MAX at ~3 min).
const TOP = 40, RAMP = 60, CREEP = .05, MAX = 48;
export const speedAt = t => Math.min(MAX, TOP - (TOP - 14) * (1 - Math.min(1, t / RAMP)) ** 1.3 + CREEP * Math.max(0, t - RAMP));

// What comes. `wide` things stand between two lanes and close both.
// The Nans de la Ciutat (nans.js NANS, the same ids); the Gegantons and the Gegants (gegants.js) alone, apart or (the
// Gegants) together across two lanes.
export const KINDS = ['alcalde', 'arlequi', 'armats', 'barret-verd', 'catala', 'dona-ullet', 'jaia', 'noia-maca', 'regidors', 'sabater'];
const GIANTS = ['gegant', 'geganta', 'lladrefaves', 'gegantona'], PAIRS = [['gegant', 'geganta'], ['lladrefaves', 'gegantona']];
export const GEGANTONS_FROM = 200, GEGANTS_FROM = 500; // metres at which they enter
// Valls's own people (owner, 1 and 2 Dec 2026; vallencs.js): far on, now and then a Nan's place is one of theirs, each its own
// dice and rest, never two close (EGG_GAP); the Alcaldessa first. `secret`: an epic, a «?» in the collection (found.js) until hit.
export const EGGS = [
  { kind: 'alcaldessa', from: 1500, share: .07, rest: 1200, secret: true },
  { kind: 'gerhard', from: 600, share: .04, rest: 1000 },
  { kind: 'exalcalde', from: 1000, share: .05, rest: 1200, secret: true },
  { kind: 'oller', from: 2000, share: .05, rest: 1500, secret: true },
  { kind: 'xat', from: 2500, share: .05, rest: 1500, secret: true },
];
export const EGG = 'alcaldessa', EGG_GAP = 250;
// A sewer cover badly put back (owner, 2 Dec 2026): one lane, lying still; it trips her (a bump), never kills: hard to see at the
// horizon. Now and then on a row's free lane, from CLAVAGUERA_FROM m, never two within CLAVAGUERA_REST m.
export const CLAVAGUERA = 'clavaguera', CLAVAGUERA_FROM = 100, CLAVAGUERA_SHARE = .12, CLAVAGUERA_REST = 250;
// `across`: a bump right across the road; any other thing stands in its lane (a pair of Gegants between two)
export const midX = t => (t.across ? 0 : LANES[t.lane] + (t.wide ? LANES[2] / 2 : 0));
// Speed bumps lie right across the road (bumps.js): nothing to dodge, she bumps over them. They lie still, so they come at her
// speed, not the closing speed of what walks towards her. One ends each phrase, in the air after it: «phrase passed».
export const BUMP_KINDS = ['banda', 'ressalt', 'pas']; // pas: a zebra crossing between two rubber bands
export const PAS_BAND = 1.9; // m from a pas's middle to each of its rubber bands
const HOPS = { pas: [-PAS_BAND, PAS_BAND] }; // where she hops on a flat thing, m from its middle (- the side she meets first); else once at it

// Fairness: she sees a row, decides (REACT) and changes lane (MOVE each); never before it is over the horizon (SEEN m ahead of
// her, half a Nan from main.js's camera).
export const REACT = .22, MOVE = .24;
const SEEN = 27 - PLAYER_AT;
export const KEEP = 7, KEEP_GIANTS = 2; // figures drawn before a Nan (a giant alone) may come again
const REST = 2, WAVE = [1.12, 1, .9, 1]; // beats of air before a phrase; each phrase's beat in a cycle of four (the 4th a set piece)
// s between a phrase's rows: 1.15 at the start, .62 at 30 s, then slowly down to .5
export const beatAt = t => Math.max(.5, t < 30 ? 1.15 - .53 * t / 30 : .62 - .0012 * (t - 30));
// A phrase's rows, left to right: x a Nan, G a giant alone, P a pair of giants apart, = the Gegants together on two lanes.
// [mask, beats since the row before], or a function of the run that lays them out. A chunk is played from `from` metres;
// mirrored half the time; the others come from a bag, never the same twice running. `set`: a set piece, which comes now and
// then (setDue): a few phrases after it unlocks, never on the metre it does, so no two runs open alike (owner, 1 Dec 2026).
export const CHUNKS = [
  { id: 'passeig', from: 0 }, // procedural: stroll()
  { id: 'escala', from: 0, rows: [['x..', 1], ['.x.', 1], ['..x', 1]] },
  { id: 'pendol', from: 0, rows: [['x..', 1], ['..x', 1], ['x..', .8]] },
  { id: 'centre', from: 0, rows: [['.x.', 1], ['x..', .8], ['.x.', .8], ['..x', 1]] },
  { id: 'vaiven', from: 120, rows: [['x..', 1], ['..x', 1], ['x..', 1], ['.G.', 1]] },
  { id: 'eslalom', from: GEGANTONS_FROM, rows: [['.xx', 1], ['x.x', 1], ['xx.', 1], ['x.x', 1]] },
  { id: 'engany', from: 350, rows: [['.x.', 1], ['xG.', 1], ['.x.', 1], ['.xx', 1]] },
  { id: 'ziga', from: 700, rows: [['x.x', 1], ['.xx', 1], ['x.x', 1], ['Gx.', 1], ['x.x', 1], ['.xx', 1]] },
  { id: 'passadis', from: GEGANTONS_FROM, set: true, rows: run => [['x.x', 1], ...Array.from({ length: 1 + Math.floor(run.rand() * 3) }, () => ['x.x', .7]), ['P.P', .7]] }, // 2-4 rows of Nans
  { id: 'porta', from: GEGANTS_FROM, set: true, rows: [['x.x', 1], ['==.', 1.5], ['.x.', 1]] },
  { id: 'cercavila', from: 900, set: true, rows: [['x.x', 1], ['.x.', 1], ['x.x', 1], ['.x.', 1], ['x.x', 1], ['==.', 1.5]] },
];
const BY_ID = Object.fromEntries(CHUNKS.map(c => [c.id, c]));

// A run's dice from its seed (mulberry32, as Pop's rules.js): the page and the server's replay roll the same rows.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newRun(rand = Math.random) {
  return { elapsed: 0, distance: 0, speed: speedAt(0), things: [], clock: 0, nextGap: 30, over: false, rand,
    free: [1], bags: {}, recent: [], lastChunks: [], recentGiants: [], seen: {}, phrase: 0, sinceSet: 0, rows: [], wave: 1, beats: 0, beat: 0,
    pairs: 0, bumps: 0, lastClosed: -1, eggAt: Object.fromEntries(EGGS.map(e => [e.kind, e.from])), clavAt: CLAVAGUERA_FROM };
}

// A shuffle bag: every one of `pool` before any comes again. A refill draws first, shuffled, the ones not among the last `keep`,
// then those in the order they came: so none comes back within `keep` draws, across the refill too.
function draw(run, name, pool, recent, keep) {
  let bag = run.bags[name];
  if (!bag?.length) {
    const fresh = pool.filter(k => !recent.includes(k));
    for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(run.rand() * (i + 1)); [fresh[i], fresh[j]] = [fresh[j], fresh[i]]; }
    bag = run.bags[name] = [...fresh, ...recent.filter(k => pool.includes(k))].reverse(); // drawn from the end
  }
  const k = bag.pop();
  recent.push(k);
  if (recent.length > keep) recent.shift();
  return k;
}

// the procedural phrase: four rows, never the same lane closed twice running; two lanes closed more often with the metres
function stroll(run) {
  const r = run.rand, two = Math.min(.5, Math.max(0, (run.distance - GEGANTONS_FROM) / 2400)), rows = [];
  let last = run.lastClosed;
  for (let i = 0; i < 4; i++) {
    if (r() < two) {
      const free = Math.floor(r() * 3);
      rows.push([[0, 1, 2].map(l => (l === free ? '.' : 'x')).join(''), 1]);
      last = -1;
      continue;
    }
    const lanes = [0, 1, 2].filter(l => l !== last), lane = lanes[Math.floor(r() * lanes.length)];
    const who = run.distance >= GEGANTONS_FROM && i === 3 ? 'G' : 'x'; // a giant alone closes it, once they are on the road
    rows.push([[0, 1, 2].map(l => (l === lane ? who : '.')).join(''), 1]);
    last = lane;
  }
  return rows;
}
// whether this phrase is a set piece: none within two phrases of the last one, one by the fifth, at random between
const setDue = run => run.sinceSet >= 2 && (run.sinceSet >= 5 || run.rand() < .3);
function nextPhrase(run) {
  const open = CHUNKS.filter(c => c.from <= run.distance), sets = open.filter(c => c.set), n = run.phrase++;
  const due = sets.length && setDue(run), fresh = sets.filter(c => !run.seen[c.id]); // a set piece not seen yet comes first
  const pool = due ? (fresh.length ? fresh : sets) : open.filter(c => !c.set);
  run.sinceSet = due || !sets.length ? 0 : run.sinceSet + 1; // counted from the first one's unlocking
  const c = BY_ID[pool.length > 1 ? draw(run, pool[0].set ? 'sets' : 'plays', pool.map(p => p.id), run.lastChunks, 1) : pool[0].id];
  run.seen[c.id] = true;
  run.wave = WAVE[n % 4];
  const laid = typeof c.rows === 'function' ? c.rows(run) : c.rows;
  const flip = run.rand() < .5, rows = (laid ?? stroll(run)).map(([m, b]) => [flip ? [...m].reverse().join('') : m, b]);
  rows[0][1] = REST + (c.set ? .5 : 0);
  rows[rows.length - 1][2] = true; // a speed bump in the air after it
  run.rows = rows;
}
// The lanes `mask` leaves free, or null if it would be a dead end: from EVERY lane free in the row before, one of them is within
// reach in the time between the two rows (or since it came over the horizon, if less).
function fits(run, mask, time, closing) {
  const reach = Math.min(2, Math.floor((Math.min(time, SEEN / closing) - REACT) / MOVE + 1e-9)), free = [0, 1, 2].filter(l => mask[l] === '.');
  return run.free.every(f => free.some(l => Math.abs(l - f) <= reach)) ? free : null;
}
// which epic takes this Nan's place, if any (each one's dice rolled only once it may come)
function egg(run) {
  const e = EGGS.find(e => run.distance >= run.eggAt[e.kind] && run.rand() < e.share);
  if (!e) return null;
  for (const o of EGGS) run.eggAt[o.kind] = Math.max(run.eggAt[o.kind], run.distance + EGG_GAP);
  run.eggAt[e.kind] = run.distance + e.rest;
  return e.kind;
}
function spawnRow(run, out, time, closing) {
  const add = (kind, lane, wide = false) => { const t = { kind, lane, wide, d: SPAWN_AT }; run.things.push(t); out.push({ type: 'spawn', thing: t }); };
  let [mask, , bump] = run.rows.shift();
  let free = fits(run, mask, time, closing);
  if (!free) { mask = [...mask].reverse().join(''); free = fits(run, mask, time, closing); } // its mirror
  for (const keep of free ? [] : run.free) { // or it opens one of the lanes she may be in; a pair broken leaves Nans
    const open = [0, 1, 2].map(l => (l === keep ? '.' : mask[l])).join('');
    const m = open.includes('=') && !open.includes('==') ? open.replace('=', 'x') : open;
    if ((free = fits(run, m, time, closing))) { mask = m; break; }
  }
  if (!free) { mask = '...'; free = run.free; }
  const giants = run.distance < GEGANTS_FROM ? ['lladrefaves', 'gegantona'] : GIANTS;
  if (mask.includes('P')) { const [a, b] = PAIRS[run.distance < GEGANTS_FROM ? 1 : run.pairs++ % 2]; add(a, 0); add(b, 2); }
  else for (let l = 0; l < 3; l++) {
    if (mask[l] === '=') { add('gegants', l, true); l++; }
    else if (mask[l] === 'G') add(draw(run, 'giants', giants, run.recentGiants, Math.min(KEEP_GIANTS, giants.length - 1)), l);
    else if (mask[l] === 'x') add(egg(run) ?? draw(run, 'nans', KINDS, run.recent, KEEP), l);
  }
  if (run.distance >= run.clavAt && run.rand() < CLAVAGUERA_SHARE) { // a cover on a lane this row leaves free
    const t = { kind: CLAVAGUERA, lane: free[Math.floor(run.rand() * free.length)], wide: false, flat: true, d: SPAWN_AT };
    run.clavAt = run.distance + CLAVAGUERA_REST;
    run.things.push(t);
    out.push({ type: 'spawn', thing: t });
  }
  if (mask !== '...') { run.free = free; run.lastClosed = free.length === 2 ? [0, 1, 2].find(l => !free.includes(l)) : -1; }
  if (bump) { // each phrase ends on a bump; a zebra crossing every fourth, the other two in turn
    const n = run.bumps++, t = { kind: n % 4 === 3 ? 'pas' : BUMP_KINDS[n % 2], lane: 1, wide: false, flat: true, across: true, d: SPAWN_AT };
    run.things.push(t);
    out.push({ type: 'spawn', thing: t });
  }
}

// Advances dt seconds with the Mulassa at x (she slides between lanes). → what happened: spawn, gone, hit, bump (over a bump or a cover).
export function step(run, dt, x) {
  const out = [];
  if (run.over) return out;
  run.elapsed += dt;
  const speed = speedAt(run.elapsed), closing = speed + TOWARDS;
  run.speed = speed;
  run.distance += speed * dt;
  run.clock += closing * dt;
  if (run.clock >= run.nextGap) { // the next row comes over the horizon
    run.clock = 0;
    if (!run.rows.length) nextPhrase(run);
    spawnRow(run, out, run.beats ? run.beats * run.beat : 9, closing); // the seconds since the row before (the first: plenty)
    if (!run.rows.length) nextPhrase(run);
    run.beats = run.rows[0][1];
    run.beat = beatAt(run.elapsed) * run.wave;
    run.nextGap = run.beats * run.beat * closing;
  }
  for (const t of run.things) {
    t.d -= (t.flat ? speed : closing) * dt;
    if (t.done) continue;
    if (t.flat) {
      const hops = HOPS[t.kind] ?? [0];
      t.hop ??= 0;
      if (t.d + hops[t.hop] > PLAYER_AT + .3) continue;
      t.done = ++t.hop === hops.length;
      if (t.across || Math.abs(midX(t) - x) < HIT_X) out.push({ type: 'bump', thing: t }); // a cover only trips her in its lane
      continue;
    }
    if (Math.abs(t.d - PLAYER_AT) >= HIT_ARC || Math.abs(midX(t) - x) >= HIT_X + (t.wide ? LANES[2] / 2 : 0)) continue;
    t.done = true;
    run.over = true;
    out.push({ type: 'hit', thing: t });
    break;
  }
  run.things = run.things.filter(t => {
    const gone = t.d < GONE_AT;
    if (gone) out.push({ type: 'gone', thing: t });
    return !gone;
  });
  return out;
}
