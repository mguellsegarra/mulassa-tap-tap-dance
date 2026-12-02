// Lane's Àlbum de topades (found.js): every figure that can end a run has its tile, name and portraits; a crash counts once as
// new; what the device kept survives a reload, a broken or foreign value starts empty; the epics are the secret ones.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { createFound, ALL, SECRET, FROM, GROUPS } = await import('../../src/jocs/games/lane/found.js');
const { KINDS, EGGS, BUMP_KINDS, CLAVAGUERA } = await import('../../src/jocs/games/lane/rules.js');
const { NAMES } = await import('../../src/jocs/games/lane/figures.js');
const ca = JSON.parse(readFileSync(new URL('../../src/jocs/games/lane/locales/ca.json', import.meta.url), 'utf8'));

// the catalogue: what can hit her, nothing that cannot, each once
const killers = [...KINDS, 'lladrefaves', 'gegantona', 'gegant', 'geganta', 'gegants', ...EGGS.map(e => e.kind)];
assert.deepEqual([...ALL].sort(), [...killers].sort(), 'every figure that ends a run, and only those');
assert.equal(new Set(ALL).size, ALL.length, 'no kind twice');
for (const k of [...BUMP_KINDS, CLAVAGUERA]) assert.ok(!ALL.includes(k), `${k} never ends a run: not in the album`);
for (const k of ALL) {
  assert.ok(NAMES[k] ?? ca[`figure.${k}`], `${k}: a name`);
  for (const f of [`${k}.webp`, `${k}-s.webp`]) assert.ok(existsSync(new URL(`../../public/jocs/lane/found/${f}`, import.meta.url)), `${f}: drawn (tools/jocs/lane-thumbs.mjs)`);
}
assert.deepEqual([...SECRET].sort(), EGGS.filter(e => e.secret).map(e => e.kind).sort(), 'the epics, and only they, are a «?»');
for (const e of EGGS) assert.equal(FROM[e.kind], e.from, `${e.kind}: its hint is the metres it comes from`);
assert.deepEqual(GROUPS.map(g => g.id), ['nans', 'gegants', 'rare', 'epic']);

// counting
let found = createFound();
assert.equal(found.size, 0);
assert.equal(found.add('sabater'), true, 'a first crash is new');
assert.equal(found.add('sabater'), false, 'a second is not');
assert.equal(found.add('banda'), false, 'a bump is never kept');
assert.equal(found.count('sabater'), 2);
assert.equal(found.size, 1);
found = createFound();
assert.equal(found.count('sabater'), 2, 'kept on the device');
// what the device holds may be anything
for (const bad of ['{', '[1,2]', '"x"', 'null']) {
  mem.set('jocs.lane.found', bad);
  assert.equal(createFound().size, 0, `${bad}: starts empty`);
}
mem.set('jocs.lane.found', JSON.stringify({ retired: 3, jaia: 1 }));
found = createFound();
assert.equal(found.size, 1, 'a kind the album no longer has is not counted');
found.add('jaia');
assert.equal(JSON.parse(mem.get('jocs.lane.found')).retired, 3, '...but kept');
console.log(`lane found: ${ALL.length} figures, ${SECRET.size} secret; counting and storage hold`);
