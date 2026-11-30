// The fake Supabase client behind the in-memory leaderboard (src/dev/mock-leaderboard.js): it answers like
// supabase/migrations/202610200001..4 do, from the seeded world of src/dev/demo-data.js. No network, nothing kept after a
// reload. Loaded on the mock service's first call, in its own chunk.
import { OTHER_MAIL, MOCK_CODE, demoPublicId } from './mock-leaderboard.js';
import { quality } from '../game/progress.js';
import { comparableScore } from '../game/score-scale.js';
import { VERSION_RULES } from '../services/leaderboard-rules.js';
import { buildWorld, family, aliasKey, bucketProblem, sumBuckets, streaks, dayString, selfStats, DEMO_SELF, PREVIOUS_VERSION } from './demo-data.js';

const MAIL = 'prova@exemple.cat', DAY = 864e5, SELF_ID = demoPublicId('\u0000self'); // the signed-in account's public id survives its renames
const order = (a, b) => b.score - a.score || b.quality - a.quality;
const KNOWN = new Set([...Object.keys(VERSION_RULES), PREVIOUS_VERSION]);

// fail: the first publication gets no answer (offline), the retry works; every call is logged in `calls` (QA reads it)
function mockClient({ world, taken, delay, account, now, fail, calls }) {
  const seen = new Set();
  let guestNumber = 0;
  let session = null, self = null, pending = '', lastStats = -Infinity, baseline = { buckets: {}, days: [] };
  const entries = new Map(), devices = new Map(), days = new Set(), refused = new Set();
  const entryOf = (season, version, run) => entries.set(`${season}|${version}|${run.difficulty}`, { ...run, season, version, units: 5 * run.perfect + 4 * run.good });
  const defOf = (season, fam) => world.boards.find(b => b.seasonId === season && family(b.version) === fam);
  const seasonFor = version => world.retired[family(version)] ?? world.open;
  const mineRow = (season, fam) => {
    const e = [...entries.values()].filter(x => self && x.season === season && family(x.version) === fam).sort(order)[0];
    return e && { pid: -2, alias: self.alias, publicId: self.publicId, released: self.released, verified: self.verified, badgeId: self.badgeId, difficulty: e.difficulty, quality: e.quality, score: e.score, max_combo: e.max_combo };
  };
  // a board as the server ranks it: every player's best, by points, the signed-in one merged in
  function ranked(season, fam) {
    const def = defOf(season, fam), mine = mineRow(season, fam), all = [...(def?.rows ?? []), ...(mine ? [mine] : [])].sort(order);
    return all.map((r, i) => ({ ...r, position: i + 1, total: all.length, is_self: r === mine }));
  }
  const place = (season, version, position) => { // the demo account's result lands exactly at `position` of that board
    const rows = ranked(season, family(version)), at = rows[position - 1] ?? rows.at(-1);
    if (!at) return; // an empty board: the account has nothing there
    entryOf(season, version, { difficulty: at.difficulty, perfect: at.perfect, good: at.good, miss: at.miss, max_combo: at.max_combo, quality: at.quality, score: at.score + 1 });
  };
  function start() {
    const kind = world.me ? 'verified' : account;
    if (!kind || kind === 'new') return;
    const verified = kind.startsWith('verified');
    session = { access_token: 'mock', user: { id: 'prova', ...(verified && { email: MAIL, email_confirmed_at: '2026-10-01T10:00:00Z' }) } };
    if (world.me) {
      self = { alias: 'ProvaRetall', publicId: SELF_ID, released: false, verified: true };
      entryOf(world.open, 'mulassa-v3', world.me);
    } else {
      self = { alias: DEMO_SELF.alias, publicId: SELF_ID, released: kind === 'released', verified };
      if (kind === 'reserved') return;
      // 'many': on a podium twice (3r, 1r), the newest closed season 7th (no podium: the end-of-season thanks), absent from one
      if (world.open === 12) { [[1, 9], [2, 15], [3, 3], [5, 21], [6, 4], [7, 12], [8, 1], [10, 9], [11, 7]].forEach(([id, n]) => place(id, id < 7 ? PREVIOUS_VERSION : 'mulassa-v3', n)); place(12, 'mulassa-v3', 6); }
      else if (world.open === 2) { place(1, PREVIOUS_VERSION, 12); place(1, 'drac-v1', 3); place(2, 'mulassa-v3', 6); place(2, 'bou-v1', 5); } else { place(1, 'mulassa-v3', 18); place(1, 'bou-v1', 4); }
    }
    baseline = selfStats([...entries.values()], now());
  }
  start();

  const wait = () => new Promise(r => setTimeout(r, delay * (0.6 + 0.8 * Math.random())));
  const ok = data => ({ data, error: null, status: 200 });
  const no = (message, status = 400) => ({ data: null, error: { message, code: 'P0001' }, status });
  const authNo = (code, status) => ({ data: {}, error: Object.assign(new Error(code), { name: 'AuthApiError', code, status }) });
  const iso = ms => (ms == null ? null : new Date(ms).toISOString());
  const visible = s => s.startsAt <= now();
  const flagged = name => { const k = aliasKey(name); if (taken && !refused.size) refused.add(k); return refused.has(k); }; // ?taken: the first nickname tried
  const held = new Set([...world.people.filter(p => !p.released).map(p => aliasKey(p.alias)), 'castellera777']); // one active profile per name

  // write_alias: a name is one active profile's; a released profile's name is somebody else's already, and a rename frees it
  function writeAlias(name) {
    const keeps = self && !self.released && self.alias === name;
    if (!keeps && (flagged(name) || held.has(aliasKey(name)))) return no('leaderboard_alias_taken', 409);
    self = { verified: false, publicId: SELF_ID, ...self, alias: name, released: false };
    return null;
  }
  const row = (r, season) => ({ position: r.position, alias: r.alias, difficulty: r.difficulty, quality: r.quality, score: r.score,
    max_combo: r.max_combo, is_self: r.is_self, total: r.total, verified: r.verified, season_id: season, public_id: r.publicId, released: r.released === true, badge_id: r.badgeId ?? null });
  const totalsOf = r => (r.pid === -2 ? (({ practice, ...rest }) => rest)(sumBuckets([baseline.buckets, ...devices.values()])) : r.pid >= 0 ? world.stats.get(r.pid) ?? {} : {});

  const hearts = new Map([['mulassa-valls', { n: 248, mine: true }], ['drac-valls', { n: 1204, mine: false }], ['bou-tradicional-valls', { n: 37, mine: false }], ['aliga-tarragona', { n: 12, mine: false }], ['os-trabucaires-valls', { n: 86, mine: false }], ['cavallets-valls', { n: 3, mine: false }]]);
  const reads = {
    get_figure_hearts: () => ok([...hearts].map(([figure_id, r]) => ({ figure_id, hearts: r.n, mine: r.mine }))),
    get_leaderboard_all(a) {
      if (world.listFail) return { data: null, error: Object.assign(new TypeError('Failed to fetch'), { name: 'TypeError' }), status: 0 }; // &board=fail: the boards' error state
      if ((a.p_period ?? 'all') !== 'all') return no('leaderboard_invalid_period');
      if (!KNOWN.has(a.p_version)) return no('leaderboard_invalid_version');
      const season = a.p_season ?? seasonFor(a.p_version);
      if (!world.seasons.some(s => s.id === season && visible(s))) return no('leaderboard_invalid_season');
      const all = ranked(season, family(a.p_version)), me = all.find(r => r.is_self);
      return ok(all.filter(r => (r.position > a.p_offset && r.position <= a.p_offset + a.p_limit) || (a.p_offset === 0 && me && Math.abs(r.position - me.position) <= 5)).map(r => row(r, season)));
    },
    // get_level_podium (202610210001): one level's best three on a figure's board, everyone's result on that level
    get_level_podium(a) {
      if (world.listFail) return { data: null, error: Object.assign(new TypeError('Failed to fetch'), { name: 'TypeError' }), status: 0 };
      if (!KNOWN.has(a.p_version)) return no('leaderboard_invalid_version');
      const season = a.p_season ?? seasonFor(a.p_version), fam = family(a.p_version), d = a.p_difficulty;
      const e = [...entries.values()].filter(x => self && x.season === season && family(x.version) === fam && x.difficulty === d).sort(order)[0];
      const mine = e && { pid: -2, alias: self.alias, publicId: self.publicId, released: self.released, verified: self.verified, badgeId: self.badgeId, difficulty: d, quality: e.quality, score: e.score };
      const all = [...(defOf(season, fam)?.rows ?? []).filter(r => r.difficulty === d), ...(mine ? [mine] : [])].sort(order);
      return ok(all.slice(0, 3).map((r, i) => ({ position: i + 1, alias: r.alias, score: r.score, quality: r.quality,
        is_self: r === mine, total: all.length, verified: r.verified, public_id: r.publicId, released: r.released === true, badge_id: r.badgeId ?? null })));
    },
    get_seasons(a) {
      const out = [];
      for (const d of world.boards.filter(b => b.figure === a.p_figure)) {
        const s = world.seasons.find(x => x.id === d.seasonId), rows = ranked(d.seasonId, family(d.version));
        if (!visible(s) || !rows.length) continue;
        const mine = rows.find(r => r.is_self);
        out.push({ season_id: s.id, name: s.name, starts_at: iso(s.startsAt), ends_at: iso(s.endsAt), version: d.version, previous_dance: d.previousDance, players: rows.length,
          podium: rows.slice(0, 3).map(r => ({ position: r.position, alias: r.alias, public_id: r.publicId, released: r.released === true, score: r.score, difficulty: r.difficulty, verified: r.verified, badge_id: r.badgeId ?? null })),
          my_position: mine?.position ?? null, my_score: mine?.score ?? null, my_difficulty: mine?.difficulty ?? null, _order: d.order });
      }
      return ok(out.sort((x, y) => y.season_id - x.season_id || y._order - x._order).map(({ _order, ...r }) => r));
    },
    get_player_card(a) {
      const hits = [];
      for (const d of world.boards) for (const r of ranked(d.seasonId, family(d.version))) if (r.publicId === a.p_public_id) hits.push({ d, r });
      for (const e of entries.values()) if (self && !hits.length && self.publicId === a.p_public_id) hits.push({ d: { seasonId: e.season, version: e.version }, r: mineRow(e.season, family(e.version)) });
      if (!hits.length) return ok([]);
      const who = hits[0].r, podiums = hits.filter(h => h.r.position <= 3).sort((x, y) => y.d.seasonId - x.d.seasonId)
        .map(h => ({ season_id: h.d.seasonId, version: h.d.version, position: h.r.position }));
      return ok([{ alias: who.alias, verified: who.verified, released: who.released === true, badge_id: who.badgeId ?? null, totals: totalsOf(who), podiums }]);
    },
  };

  // the v2 reads carry the badge; the old ones keep the shape cached clients know
  for (const name of ['get_leaderboard_all', 'get_level_podium', 'get_player_card']) {
    const full = reads[name];
    reads[`${name}_v2`] = full;
    reads[name] = a => { const out = full(a); return out.data ? { ...out, data: out.data.map(({ badge_id, ...r }) => r) } : out; };
  }
  const writes = {
    // the server's pace (&heartfail: it refuses), for trying a heart that shows before the answer
    set_figure_heart: ({ p_figure, p_on }) => new Promise(done => setTimeout(() => {
      if (/[?&]heartfail\b/.test(location.search)) { done(no('figure_heart_limit', 400)); return; }
      const r = hearts.get(p_figure) ?? { n: 0, mine: false };
      if (r.mine !== p_on) { r.mine = p_on; r.n += p_on ? 1 : -1; }
      hearts.set(p_figure, r); done(ok(r.n));
    }, 900)),
    my_profile: () => ok(self ? [{ alias: self.alias, verified: self.verified, published: entries.size > 0, released: self.released === true, public_id: self.publicId }] : []),
    my_profile_v2: () => ok(self ? [{ alias: self.alias, verified: self.verified, published: entries.size > 0, released: self.released === true, public_id: self.publicId, badge_id: self.verified ? self.badgeId ?? null : null }] : []),
    set_profile_badge(a) {
      if (!self?.verified || self.released) return no('leaderboard_not_confirmed', 403);
      if (a.p_owner !== self.publicId) return no('leaderboard_owner_mismatch', 401);
      self.badgeId = a.p_badge_id;
      return ok(a.p_badge_id);
    },
    // the one-time sheets this profile has seen (202611030001); in memory, so a reload forgets them
    my_seen_notices: a => (a.p_owner !== session?.user?.id ? no('leaderboard_owner_mismatch', 401) : ok(self ? [...seen] : [])),
    mark_notice_seen(a) {
      if (!self) return ok(null);
      if (a.p_owner !== session?.user?.id) return no('leaderboard_owner_mismatch', 401);
      seen.add(a.p_notice); return ok(null);
    },
    my_alias: () => ok(self?.alias ?? null),
    update_alias: a => writeAlias(a.p_alias) ?? ok(a.p_alias),
    submit_result(a) {
      if (fail) { fail = false; return { data: null, error: Object.assign(new TypeError('Failed to fetch'), { name: 'TypeError' }), status: 0 }; }
      const refusal = !self || self.released ? writeAlias(a.p_alias) : null; // an active profile publishes under its stored name
      if (refusal) return refusal;
      const season = seasonFor(a.p_version), q = quality({ perfect: a.p_perfect, good: a.p_good, miss: a.p_miss }), units = 5 * a.p_perfect + 4 * a.p_good;
      const points = comparableScore(a.p_score, a.p_difficulty, a.p_version), key = `${season}|${a.p_version}|${a.p_difficulty}`, previous = entries.get(key);
      const improved = !previous || points > previous.score || (points === previous.score && units > previous.units); // as submit_result
      if (improved) entryOf(season, a.p_version, { difficulty: a.p_difficulty, perfect: a.p_perfect, good: a.p_good, miss: a.p_miss, max_combo: a.p_max_combo, quality: q, score: points });
      const saved = entries.get(key);
      return ok([{ improved, quality: saved.quality, score: saved.score }]);
    },
    // merge_stats (202610200003): once a minute, 8 devices, known buckets only, numbers never go down, plausible days
    merge_stats(a) {
      if (!self) return no('leaderboard_auth_profile_missing', 401);
      if (a.p_owner !== session?.user?.id) return no('leaderboard_owner_mismatch', 401);
      if (now() - lastStats < 60e3) return no('leaderboard_rate_limit');
      const mine = devices.get(a.p_device) ?? {};
      if (!devices.has(a.p_device) && devices.size >= 8) return no('leaderboard_device_limit');
      for (const [k, c] of Object.entries(a.p_buckets ?? {})) {
        const problem = bucketProblem(k, c);
        if (problem) return no(`leaderboard_${problem}`);
        const flat = o => Object.entries(o ?? {}).flatMap(([n, v]) => (typeof v === 'number' ? [[n, v]] : n === 'errors' ? Object.entries(v).map(([e, x]) => [`e.${e}`, x]) : []));
        const before = new Map(flat(mine[k]));
        if (flat(c).some(([n, v]) => v < (before.get(n) ?? 0))) return no('leaderboard_stats_decreased');
      }
      const first = world.seasons[1].startsAt - DAY;
      for (const d of a.p_days ?? []) if (!/^\d{4}-\d\d-\d\d$/.test(d) || Date.parse(d) > now() + DAY * 1.5 || Date.parse(d) < first) return no('leaderboard_invalid_day');
      devices.set(a.p_device, { ...mine, ...a.p_buckets });
      (a.p_days ?? []).forEach(d => days.add(d));
      lastStats = now();
      return ok(null);
    },
    my_stats() {
      if (!self) return no('leaderboard_auth_profile_missing', 401);
      const all = [...new Set([...baseline.days, ...days])].sort(), run = streaks(all, dayString(now()));
      return ok([{ buckets: sumBuckets([baseline.buckets, ...devices.values()]), days: all, days_played: all.length, current_streak: run.current, longest_streak: run.longest }]);
    },
  };

  // shortcut: leaving the demo profile (sign-out, switch) drops its rows; the real server keeps them, so counts dip by one in the demo
  const forget = () => { self = null; seen.clear(); entries.clear(); devices.clear(); days.clear(); baseline = { buckets: {}, days: [] }; };
  return {
    mulassaPersistentStorage: true,
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      async signInAnonymously() { await wait(); session = { access_token: 'mock', user: { id: `guest-${++guestNumber}` } }; return { data: { session }, error: null }; },
      async signOut() { session = null; forget(); return { error: null }; },
      // the e-mail flow (src/services/leaderboard.js sendCode / verifyCode): Supabase Auth's answers, no mail
      async updateUser({ email }) { await wait(); if (email === OTHER_MAIL) return authNo('email_exists', 422); pending = email; return { data: {}, error: null }; },
      async signInWithOtp({ email }) { await wait(); return email === OTHER_MAIL ? { data: {}, error: null } : authNo('otp_disabled', 422); },
      async verifyOtp({ email, token, type }) {
        await wait();
        if (token !== MOCK_CODE) return authNo('otp_expired', 403);
        if (type === 'email_change' && session && email === pending) { // the code confirms the pending address: now it counts
          pending = ''; session = { access_token: 'mock', user: { id: session.user.id, email, email_confirmed_at: new Date(now()).toISOString() } };
          if (self) self.verified = true;
          return { data: {}, error: null };
        }
        if (type !== 'email' || email !== OTHER_MAIL) return authNo('otp_expired', 403);
        // another profile: this browser switches to it (nothing of the one before is merged)
        session = { access_token: 'mock', user: { id: 'altre', email, email_confirmed_at: '2026-09-30T09:00:00Z' } };
        forget(); self = { alias: 'Castellera777', publicId: SELF_ID, released: false, verified: true };
        entryOf(world.open, 'mulassa-v3', { difficulty: 2, quality: 94, score: 150000, max_combo: 210, perfect: 0, good: 0, miss: 0 });
        return { data: {}, error: null };
      },
    },
    functions: { async invoke() { await wait(); forget(); return { data: { deleted: true }, error: null }; } },
    async rpc(name, a) {
      calls.push(name);
      await wait();
      if (reads[name]) return reads[name](a);
      if (!session) return no('leaderboard_auth_required', 401);
      return writes[name]?.(a) ?? no('unknown', 404);
    },
  };
}

// Options (all optional, all demo-only): taken (the first nickname tried is somebody's), delay (ms of fake latency),
// board: 'me' | 'empty' | 'fail' (every board read fails), seasons: 'launch' | 'later' | 'many', drac: 'empty', account (ACCOUNTS), fail (first publication offline),
// now (a clock), calls (an array that collects the RPC names). `charts` and `finaleT` are accepted and unused.
export function mockLeaderboardClient({ taken = false, delay = 500, board = null, seasons = 'launch', drac = null, account = null, now = () => Date.now(), fail = false, calls = [] } = {}) {
  const world = buildWorld({ world: ['later', 'many'].includes(seasons) ? seasons : 'launch', board, drac, now: now() });
  if (board === 'fail') world.listFail = true;
  return mockClient({ world, taken, delay, account, now, fail, calls });
}
