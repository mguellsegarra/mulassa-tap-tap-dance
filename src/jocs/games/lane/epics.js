// The epics (owner, 1 and 2 Dec 2026; figures.js): far on, now and then a Nan of the run is shown as the Alcaldessa or the former
// mayor, and only a crash says who (the end sheet's name). Chosen on the page alone (road.js), on dice of their own from the
// run's seed: the replayed rules (rules.js) never see them, so tuning them never changes a log's metres nor RUN_VERSION.
// The ramp (owner, 2 Dec 2026; B-3500 in docs/jocs/lane-ranking.md): from `from` m their share of the Nans rises and their rest
// shrinks up to PEAK m, so the further she goes the likelier a crash into one; one not met yet is sure by `sure` m.
import { seeded } from './rules.js';

export const EPICS = [ // the Alcaldessa first: on a Nan both may take, she does
  { kind: 'alcaldessa', from: 1200, share: [.05, .45], rest: [500, 110], sure: 2000 },
  { kind: 'exalcalde', from: 800, share: [.04, .25], rest: [600, 150], sure: 1600 },
];
// GAP: m between two different ones. While a walking figure crosses the 78.6 m road span, the runner covers less than that.
// Each epic rests at least 110 m, so road.js only needs one pooled view of each.
export const PEAK = 3500, GAP = [150, 80], CURVE = 1.2, SALT = 0xA1CA1DE5;
const lerp = ([a, b], p) => a + (b - a) * p;
const ramp = (d, from) => Math.min(1, Math.max(0, (d - from) / (PEAK - from))) ** CURVE;

// → pick(m): what the Nan sent at m metres is shown as, an epic's kind or null. Calls in the run's order, Nans only.
export function createEpics(seed) {
  const rand = seeded((seed ^ SALT) >>> 0), next = Object.fromEntries(EPICS.map(e => [e.kind, e.from])), met = {};
  return m => {
    const e = EPICS.find(e => m >= next[e.kind] && ((!met[e.kind] && m >= e.sure) || rand() < lerp(e.share, ramp(m, e.from))));
    if (!e) return null;
    const p = ramp(m, e.from);
    for (const o of EPICS) next[o.kind] = Math.max(next[o.kind], m + lerp(GAP, p));
    next[e.kind] = m + lerp(e.rest, p);
    met[e.kind] = true;
    return e.kind;
  };
}
