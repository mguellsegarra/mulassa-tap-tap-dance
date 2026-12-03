// Lane (and shared Pop/Lane) board publication, account-change sync, and dev mock fidelity:
// 1. Error mapping (src/jocs/ranking/service.js): <game>_profile_required distinguishes no profile row (→ 'noname', create
//    flow + auto prompt) from a released profile (→ 'released', rename flow, no auto prompt); leaderboard_auth_required (401)
//    maps to 'noname'; network/session-switch races fall back to 'unavailable'.
// 2. Account changes in ⚙ → Perfil (src/jocs/settings.js + ranking/ui.js): onAccount triggers sync() on Home so an unclaimed
//    pending run goes out under the new owner, another owner's run never does, Home Top 3 .me refreshes, and an open end-of-run
//    create dialog keeps its pending run for named().
// 3. Dev mock (src/jocs/ranking/mock.js): re-reads the created/switched alias instead of hardcoding 'Tu_mateix'.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

process.env.VITE_SUPABASE_URL = 'https://test.invalid';
const root = fileURLToPath(new URL('../..', import.meta.url));
const mem = new Map();
const makeEl = (tag = 'div') => {
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(), hidden: false, textContent: '', href: '', dataset: {}, children: [],
    className: '',
    classList: {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      toggle: (c, on) => (on === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : on ? classes.add(c) : classes.delete(c)),
      contains: c => classes.has(c),
    },
    animate() {}, addEventListener() {}, focus() {}, setAttribute() {},
    replaceChildren(...kids) { this.children = kids; },
    append(...kids) { this.children.push(...kids); },
    closest: () => makeEl(),
    querySelector: () => null,
  };
  return node;
};
let els = {}, dialogOpen = false;
const resetDom = () => { els = {}; dialogOpen = false; };
Object.assign(globalThis, {
  localStorage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
  document: {
    documentElement: { lang: 'ca' },
    getElementById: id => (els[id] ??= makeEl()),
    createElement: tag => makeEl(tag),
    querySelector: sel => (sel === 'dialog[open]' && dialogOpen ? makeEl('dialog') : null),
    activeElement: null, body: {}, addEventListener() {},
  },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  addEventListener() {},
  location: { search: '' },
});

// Client stub controlled per scenario
const state = {
  uid: null, token: null, invoke: null, rpc: null,
};
globalThis.__client = {
  auth: { getSession: async () => ({ data: { session: state.uid && { user: { id: state.uid }, access_token: state.token } } }) },
  functions: { invoke: (...a) => state.invoke(...a) },
  rpc: (...a) => state.rpc(...a),
};

const stub = {
  '../../services/supabase-client.js': 'export const getClient = async () => globalThis.__client;',
  '../../ui/badge-svg.js': 'export const CHECK_SVG = ""; export const badgeArtOf = () => null;',
};
const server = await createServer({
  configFile: false, root, logLevel: 'silent', appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [{
    name: 'lane-publish-stubs', enforce: 'pre',
    resolveId(id) { return id in stub ? `\0stub:${id}` : null; },
    load(id) { return id.startsWith('\0stub:') ? stub[id.slice(6)] : null; },
  }],
});

const httpErr = body => ({ error: { context: { json: async () => body } } });
const errCode = p => p.then(() => null, e => e.code);
const wait = ms => new Promise(go => setTimeout(go, ms));

try {
  const lane = await server.ssrLoadModule('/src/jocs/games/lane/ranking.js');
  const pop = await server.ssrLoadModule('/src/jocs/games/pop/ranking.js');
  const { setupRankingUI } = await server.ssrLoadModule('/src/jocs/ranking/ui.js');
  const { rankingMock } = await server.ssrLoadModule('/src/jocs/ranking/mock.js');

  // --- 1. Error mapping: lane and pop ---
  for (const [name, svc, runOf] of [
    ['lane', lane, seed => ({ v: 1, seed, ticks: 240, moves: [], metres: 67 })],
    ['pop', pop, seed => ({ v: 6, seed, points: 67 })],
  ]) {
    const profileErr = `${name}_profile_required`;

    // 1a. <game>_profile_required with NO profile row -> 'noname' (and unclaimed so user can create OR recover)
    svc.forget();
    state.uid = 'anon-norow'; state.token = 'tok-anon';
    state.invoke = async () => httpErr({ error: profileErr });
    state.rpc = async fn => (fn === 'my_profile_v2' ? { data: [], error: null } : { data: [], error: null });
    const r1 = runOf(10);
    svc.keep(r1);
    assert.equal(await errCode(svc.publish(r1)), 'noname', `${name}: session without profile row maps to noname`);
    assert.equal(svc.pending().owner, undefined, `${name}: unclaimed so recovery under another account can publish it`);

    // 1b. <game>_profile_required with a RELEASED profile -> 'released' (and keeps owner)
    svc.forget();
    state.uid = 'guest-rel'; state.token = 'tok-rel';
    state.invoke = async () => httpErr({ error: profileErr });
    state.rpc = async fn => (fn === 'my_profile_v2' ? { data: [{ alias: 'Vell', released: true, public_id: 'p1' }], error: null } : { data: [], error: null });
    const r2 = runOf(11);
    svc.keep(r2);
    assert.equal(await errCode(svc.publish(r2)), 'released', `${name}: released profile maps to released`);
    assert.equal(svc.pending().owner, 'guest-rel', `${name}: released profile keeps ownership of its run`);

    // 1c. leaderboard_auth_required (401) -> 'noname' (and unclaimed)
    svc.forget();
    state.uid = 'stale-u'; state.token = 'tok-stale';
    state.invoke = async () => httpErr({ error: 'leaderboard_auth_required' });
    state.rpc = async () => { throw new Error('rpc should not run on 401'); };
    const r3 = runOf(12);
    svc.keep(r3);
    assert.equal(await errCode(svc.publish(r3)), 'noname', `${name}: leaderboard_auth_required maps to noname`);
    assert.equal(svc.pending().owner, undefined, `${name}: stale auth does not claim the run`);

    // 1d. authentication_required (401) -> 'noname'
    svc.forget();
    state.uid = 'unconf-u'; state.token = 'tok-unconf';
    state.invoke = async () => httpErr({ error: 'authentication_required' });
    const r4 = runOf(13);
    svc.keep(r4);
    assert.equal(await errCode(svc.publish(r4)), 'noname', `${name}: authentication_required maps to noname`);
    assert.equal(svc.pending().owner, undefined);

    // 1e. <game>_profile_required when my_profile_v2 fails (offline/error) -> 'unavailable' (never guesses)
    svc.forget();
    state.uid = 'u-net'; state.token = 'tok-net';
    state.invoke = async () => httpErr({ error: profileErr });
    state.rpc = async () => ({ data: null, error: { message: 'network down' } });
    const r5 = runOf(14);
    svc.keep(r5);
    assert.equal(await errCode(svc.publish(r5)), 'unavailable', `${name}: failed profile lookup stays unavailable`);

    // 1f. <game>_profile_required when session switches mid-request -> 'unavailable' (never reads other user's profile)
    svc.forget();
    state.uid = 'u-a'; state.token = 'tok-a';
    let rpcCalls = 0;
    state.invoke = async () => { state.uid = 'u-b'; state.token = 'tok-b'; return httpErr({ error: profileErr }); };
    state.rpc = async () => { rpcCalls++; return { data: [{ alias: 'B', released: true }], error: null }; };
    const r6 = runOf(15);
    svc.keep(r6);
    assert.equal(await errCode(svc.publish(r6)), 'unavailable', `${name}: session switch aborts profile lookup`);
    assert.equal(rpcCalls, 0, `${name}: never inspects another account's profile`);
  }

  // --- 1g. UI flow for no-profile-row vs released vs leaderboard_auth_required ---
  {
    resetDom();
    els['end-menu'] = makeEl(); els['end-menu'].hidden = false;
    let asked = 0;
    const ui = setupRankingUI({
      game: 'lane', t: k => k, raiseBest() {}, focusBack() {},
      service: async () => lane,
      body: r => r,
      runLine: b => [`${b.metres} m`],
      askName: () => { asked++; },
    });

    // No profile row -> create + auto prompt
    lane.forget();
    state.uid = 'anon-1'; state.token = 'tok-1';
    state.invoke = async () => httpErr({ error: 'lane_profile_required' });
    state.rpc = async () => ({ data: [], error: null });
    await ui.publish({ v: 1, seed: 20, ticks: 240, moves: [], metres: 80 });
    assert.equal(els['end-rank'].textContent, 'rank.noName');
    assert.equal(els['end-name'].hidden, false);
    assert.equal(els['end-name'].dataset.kind, 'create');
    assert.equal(els['end-name'].href, '/#nom-lane');
    await wait(750);
    assert.equal(asked, 1, 'no profile row triggers the auto create-profile prompt');

    // Released profile -> rename + NO auto prompt
    lane.forget();
    asked = 0;
    state.uid = 'rel-1'; state.token = 'tok-rel';
    state.invoke = async () => httpErr({ error: 'lane_profile_required' });
    state.rpc = async () => ({ data: [{ alias: 'Antic', released: true, public_id: 'p-rel' }], error: null });
    await ui.publish({ v: 1, seed: 21, ticks: 240, moves: [], metres: 90 });
    assert.equal(els['end-name'].hidden, false);
    assert.equal(els['end-name'].dataset.kind, 'rename');
    assert.equal(els['end-name'].href, '/#nom-lane-canvi');
    await wait(750);
    assert.equal(asked, 0, 'released profile shows rename button only, no auto prompt');

    // leaderboard_auth_required -> create + auto prompt
    lane.forget();
    asked = 0;
    state.uid = 'bad-1'; state.token = 'tok-bad';
    state.invoke = async () => httpErr({ error: 'leaderboard_auth_required' });
    await ui.publish({ v: 1, seed: 22, ticks: 240, moves: [], metres: 95 });
    assert.equal(els['end-rank'].textContent, 'rank.noName');
    assert.equal(els['end-name'].hidden, false);
    assert.equal(els['end-name'].dataset.kind, 'create');
    await wait(750);
    assert.equal(asked, 1, 'leaderboard_auth_required triggers the create prompt');
  }

  // --- 1h. The play clock's refusal (lane_record's lane_too_soon, lane-score's 429) keeps the run to send again; the
  // distance refusal (implausible) can never pass and drops it. Through lane-score's own reason/status tables, on the end
  // sheet and on the home's sync.
  {
    const fn = readFileSync(new URL('../../supabase/functions/lane-score/index.ts', import.meta.url), 'utf8');
    const KNOWN = eval(fn.match(/const KNOWN = (\[[^\]]*\]);/)[1]);
    const STATUS = eval(`(${fn.match(/const STATUS[^=]*= (\{[^}]*\});/)[1]})`);
    const reason = m => KNOWN.find(k => m.includes(k)) ?? 'unavailable';
    assert.equal(reason('lane_too_soon'), 'lane_too_soon');
    assert.equal(STATUS.lane_too_soon, 429, 'too soon is a wait, not an unprocessable run');
    assert.equal(STATUS.implausible, 422);
    resetDom();
    els['end-menu'] = makeEl(); els['end-menu'].hidden = false;
    const ui = setupRankingUI({ game: 'lane', t: k => k, raiseBest() {}, focusBack() {}, service: async () => lane, body: r => r });
    state.uid = 'clock-u'; state.token = 'tok-clock';
    state.rpc = async () => ({ data: [], error: null });
    for (const [db, kept] of [['lane_too_soon', true], ['implausible', false]]) {
      state.invoke = async () => httpErr({ error: reason(db) });
      lane.forget();
      await ui.publish({ v: 1, seed: 40, ticks: 240, moves: [], metres: 80 });
      assert.equal(lane.pending()?.seed === 40, kept, `${db} on the end sheet: ${kept ? 'kept' : 'dropped'}`);
      lane.forget(); lane.keep({ v: 1, seed: 41, ticks: 240, moves: [], metres: 80 });
      els['end-menu'].hidden = true;
      await ui.sync();
      assert.equal(lane.pending()?.seed === 41, kept, `${db} on the home's sync: ${kept ? 'kept' : 'dropped'}`);
      els['end-menu'].hidden = false;
    }
    lane.forget();
  }

  // --- 2. Account change re-sync on Home (create/recover/switch) without leaking another owner's run ---
  {
    resetDom();
    els['end-menu'] = makeEl(); els['end-menu'].hidden = true; // on Home
    els['menu-top'] = makeEl(); els['menu-top'].hidden = true;
    els['menu-top-list'] = makeEl();
    els['menu-top-count'] = makeEl();
    let bestRaised = 0;
    const listeners = new Set();
    const emitAccount = () => { for (const f of listeners) f({ type: 'changed' }); };
    const ui = setupRankingUI({
      game: 'lane', t: k => k, raiseBest: n => { if (n > bestRaised) bestRaised = n; }, focusBack() {},
      service: async () => lane,
      body: r => r,
      onAccount: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    });
    assert.equal(typeof ui.accountChanged, 'function', 'rankingUI exposes accountChanged');

    // 2a. Unclaimed run waiting on Home -> user recovers account B in ⚙ → Perfil -> published right away & Top 3 .me updates
    lane.forget();
    const sentRuns = [];
    const boardRows = () => [
      { position: 1, alias: 'LaiaA', score: 150, is_self: state.uid === 'user-A', total: 2, public_id: 'pub-a', released: false, verified: true, badge_id: null },
      { position: 2, alias: 'Castellera777', score: 120, is_self: state.uid === 'user-B', total: 2, public_id: 'pub-b', released: false, verified: true, badge_id: null },
    ];
    lane.keep({ v: 1, seed: 30, ticks: 240, moves: [], metres: 120 });
    state.uid = 'user-B'; state.token = 'tok-B';
    state.invoke = async (fn, { body, headers }) => {
      await wait(20);
      sentRuns.push({ fn, auth: headers.Authorization, seed: body.seed });
      return { data: { score: body.metres, best: 120, improved: true, position: 2 }, error: null };
    };
    state.rpc = async fn => {
      if (fn === 'my_profile_v2') return { data: [{ alias: state.uid === 'user-B' ? 'Castellera777' : 'LaiaA', released: false, public_id: state.uid === 'user-B' ? 'pub-b' : 'pub-a' }], error: null };
      if (fn === 'my_lane') return { data: [{ score: 120, position: 2 }], error: null };
      if (fn === 'get_lane_board') return { data: boardRows(), error: null };
      return { data: [], error: null };
    };
    // Simulate burst of two account events (verifyCode + onAuthStateChange)
    emitAccount();
    emitAccount();
    await wait(80);
    assert.equal(sentRuns.length, 1, 'unclaimed pending run is published once immediately on account change');
    assert.equal(sentRuns[0].auth, 'Bearer tok-B', 'published under the recovered owner');
    assert.equal(lane.pending(), null, 'pending run cleared after sync');
    assert.equal(bestRaised, 120, 'device best raised from synced board standing');
    assert.equal(els['menu-top'].hidden, false, 'Home Top 3 shown');
    const meIndicesB = els['menu-top-list'].children.map((li, i) => (li.className.includes('me') ? i : -1)).filter(i => i >= 0);
    assert.deepEqual(meIndicesB, [1], 'Home Top 3 highlights user-B as .me');

    // 2b. Pending run owned by user-A -> switch to user-B -> NEVER sent under user-B, Top 3 still refreshes .me
    lane.forget();
    sentRuns.length = 0;
    lane.keep({ v: 1, seed: 31, ticks: 240, moves: [], metres: 200, owner: 'user-A' });
    // First sync under user-A fails offline? Already owned by A; now switch to user-B
    state.uid = 'user-B'; state.token = 'tok-B';
    emitAccount();
    await wait(80);
    assert.equal(sentRuns.length, 0, "user-A's pending run is NEVER sent under user-B");
    assert.equal(lane.pending()?.owner, 'user-A', "user-A's pending run stays untouched");
    const meIndicesAfterSwitch = els['menu-top-list'].children.map((li, i) => (li.className.includes('me') ? i : -1)).filter(i => i >= 0);
    assert.deepEqual(meIndicesAfterSwitch, [1], 'Home Top 3 .me stays synced to user-B');

    // Switch back to user-A -> Top 3 .me moves to user-A and A's pending run publishes under A!
    state.uid = 'user-A'; state.token = 'tok-A';
    emitAccount();
    await wait(80);
    assert.equal(sentRuns.length, 1, "returning to user-A sends user-A's pending run");
    assert.equal(sentRuns[0].auth, 'Bearer tok-A');
    assert.equal(lane.pending(), null);
    const meIndicesA = els['menu-top-list'].children.map((li, i) => (li.className.includes('me') ? i : -1)).filter(i => i >= 0);
    assert.deepEqual(meIndicesA, [0], 'Home Top 3 .me refreshes to user-A');

    // 2c. On end sheet with create-profile dialog open: onAccount does NOT steal pending() from named()
    lane.forget();
    sentRuns.length = 0;
    els['end-menu'].hidden = false;
    dialogOpen = true;
    lane.keep({ v: 1, seed: 32, ticks: 240, moves: [], metres: 140 });
    state.uid = 'user-B'; state.token = 'tok-B';
    emitAccount();
    await wait(80);
    assert.equal(sentRuns.length, 0, 'open end-of-run profile dialog keeps pending run for named()');
    assert.equal(lane.pending()?.seed, 32);
    dialogOpen = false;
    await ui.named();
    assert.equal(sentRuns.length, 1, 'named() publishes the pending run when the dialog closes');
    assert.equal(els['end-rank'].textContent, 'rank.newBest');
  }

  // --- 2d. Wiring check: Lane, Pop, and shared settings.js wire onAccount ---
  {
    const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    assert.match(read('src/jocs/settings.js'), /\bonAccount\b/, 'settings.js exposes onAccount');
    assert.match(read('src/jocs/games/lane/settings.js'), /\bonAccount\b/, 'lane/settings.js re-exports onAccount');
    assert.match(read('src/jocs/games/pop/settings.js'), /\bonAccount\b/, 'pop/settings.js re-exports onAccount');
    assert.match(read('src/jocs/games/lane/account.js'), /\bonAccount\b.*accountChanged/s, 'lane/account.js binds onAccount to rankingUI.accountChanged');
    assert.match(read('src/jocs/games/pop/main.js'), /\bonAccount\b.*accountChanged/s, 'pop/main.js binds onAccount to rankingUI.accountChanged');
  }

  // --- 3. Dev mock fidelity (src/jocs/ranking/mock.js) ---
  {
    globalThis.location.search = '?sense-nom';
    let alias = null;
    const mock = rankingMock({ scoreOf: r => r.metres, step: 12, named: async () => alias });
    assert.equal((await mock.me()).name, null, 'nameless before profile creation');
    assert.equal(await errCode(mock.publish({ seed: 1, metres: 67 })), 'noname');

    // Profile created with alias 'LaiaValls'
    alias = 'LaiaValls';
    const res = await mock.publish({ seed: 1, metres: 67 });
    assert.equal(res.score, 67);
    assert.equal((await mock.me()).name, 'LaiaValls', 'me() re-reads created alias');
    const rows = await mock.board();
    assert.equal(rows.find(r => r.is_self)?.alias, 'LaiaValls', 'board() uses created alias instead of Tu_mateix');
    assert.equal((await mock.player('mock-me'))?.alias, 'LaiaValls', 'player() card uses created alias');

    // Switched to another profile 'Castellera777'
    alias = 'Castellera777';
    assert.equal((await mock.me()).name, 'Castellera777', 'me() reflects switched alias');
    assert.equal((await mock.board()).find(r => r.is_self)?.alias, 'Castellera777', 'board() reflects switched alias');
    assert.equal((await mock.player('mock-me'))?.alias, 'Castellera777', 'player() reflects switched alias');
    globalThis.location.search = '';
  }

  console.log('lane-publish: error mapping, account sync, and mock fidelity ok');
} finally {
  await server.close();
}
