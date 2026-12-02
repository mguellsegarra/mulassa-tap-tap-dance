// What she has crashed into (owner, 2 Dec 2026): every figure that ended a run, on this device, as `jocs.lane.best` (main.js);
// the bumps and covers never end one, so they are not in it. No DOM: found-sheet.js draws it. The epics stay a «?» until hit.
import { KINDS, EGGS, GEGANTONS_FROM, GEGANTS_FROM } from './rules.js';
import { store } from '#plassa/storage.js';

const KEY = 'jocs.lane.found';
// the collection's groups, in order; `from`: the metres from which a kind comes (the hint under a «?» or a pending tile)
export const GROUPS = [
  { id: 'nans', kinds: [...KINDS] },
  { id: 'gegants', kinds: ['lladrefaves', 'gegantona', 'gegant', 'geganta', 'gegants'] },
  { id: 'rare', kinds: EGGS.filter(e => !e.secret).map(e => e.kind) },
  { id: 'epic', kinds: EGGS.filter(e => e.secret).map(e => e.kind), secret: true },
];
export const FROM = { lladrefaves: GEGANTONS_FROM, gegantona: GEGANTONS_FROM, gegant: GEGANTS_FROM, geganta: GEGANTS_FROM, gegants: GEGANTS_FROM,
  ...Object.fromEntries(EGGS.map(e => [e.kind, e.from])) };
export const ALL = GROUPS.flatMap(g => g.kinds);
export const SECRET = new Set(GROUPS.filter(g => g.secret).flatMap(g => g.kinds));

function read() {
  try { const o = JSON.parse(store.get(KEY)); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
// kind → times met; a kind the catalogue no longer knows is kept, not drawn
export function createFound() {
  const met = read();
  return {
    count: kind => met[kind] | 0,
    get size() { return ALL.filter(k => met[k]).length; },
    total: ALL.length,
    // → whether it is new; saved at once (a crash may be the last thing before the page goes)
    add(kind) {
      if (!ALL.includes(kind)) return false;
      met[kind] = (met[kind] | 0) + 1;
      store.set(KEY, JSON.stringify(met));
      return met[kind] === 1;
    },
  };
}
