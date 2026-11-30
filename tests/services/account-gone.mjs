// The RPC and native bridge are fakes. Keep the real account listeners and stats storage.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createLeaderboardService } from '../../src/services/leaderboard.js';
import { loadStats, recordRun, saveStats, setStatsOwner } from '../../src/game/stats.js';
import { createStatsSync } from '../../src/services/stats-sync.js';

const service = client => createLeaderboardService({ configured: true, publishingEnabled: true, getClient: async () => client });

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: k => data.delete(k),
  };
});

function bridge() {
  let listener;
  const plugin = {
    session: { userId: 'A', generation: 1 }, gone: [], outs: [],
    async bootstrap() { return { sessionVersion: 1, session: this.session, gone: [...this.gone] }; },
    async sessionToken() { return { token: 'synthetic' }; },
    async addListener(_, fn) { listener = fn; },
    async signOut(args) { this.outs.push(args); return {}; },
    deliver(userId) { listener({ type: 'gone', userId, prevUserId: userId, generation: 3 }); },
  };
  return plugin;
}

for (const [mode, error] of [
  ['web', 'leaderboard_auth_required'], ['web', 'leaderboard_auth_profile_missing'],
  ['native', 'leaderboard_auth_required'], ['new generation', 'leaderboard_auth_profile_missing'],
]) {
  test(mode + ' ignores a stale ' + error, async () => {
    const plugin = bridge(), start = Promise.withResolvers(), reply = Promise.withResolvers();
    let bearer;
    const client = { rpc() {
      start.resolve();
      return Object.assign(reply.promise, { setHeader(name, value) { if (name === 'Authorization') bearer = value; } });
    } };
    if (mode === 'web') {
      client.auth = {
        getSession: async () => ({ data: { session: { user: { id: plugin.session.userId }, access_token: 'synthetic' } } }),
        signOut: () => plugin.signOut(),
      };
    } else client.mulassaSessionPlugin = plugin;
    const board = service(client), events = [];
    board.onAccount(e => events.push(e));
    const request = board.setBadge('blue', 'public-A');
    await start.promise;
    plugin.session = { userId: mode === 'new generation' ? 'A' : 'B', generation: 2 };
    reply.resolve({ error: { message: error } });
    await assert.rejects(request, { code: 'session' });
    assert.equal(bearer, 'Bearer synthetic');
    assert.deepEqual(plugin.outs, []);
    assert.deepEqual(events, []);
  });
}

test('a missing native player is reported through conditional signOut', async () => {
  const plugin = bridge(), events = [];
  const board = service({ mulassaSessionPlugin: plugin, rpc: () => ({ error: { message: 'leaderboard_auth_profile_missing' } }) });
  board.onAccount(e => events.push(e));
  await assert.rejects(board.setBadge('blue', 'public-A'));
  assert.deepEqual(plugin.outs, [{ userId: 'A', generation: 1, gone: true }]);
  assert.deepEqual(events, []);
});

test('bootstrap and resume acknowledge only a persisted deletion', async () => {
  const plugin = bridge(), acks = [];
  plugin.session = null;
  plugin.gone = ['A', 'B'];
  const data = new Map([['stats-v1', JSON.stringify({ deviceId: 'device', owners: { A: {}, B: {}, C: {} } })]]);
  let refuse = 'read';
  globalThis.localStorage = {
    getItem(k) { if (refuse === 'read') throw Error('blocked'); return data.get(k) ?? null; },
    setItem(k, v) { if (k === refuse) throw Error('full'); data.set(k, v); },
    removeItem(k) { if (k === refuse) throw Error('blocked'); data.delete(k); },
  };
  plugin.ackGone = async ({ userId }) => {
    acks.push({ userId, persisted: !(userId in JSON.parse(data.get('stats-v1')).owners) });
  };
  const board = service({ mulassaSessionPlugin: plugin });
  await board.ownerId(); // no stats listener yet
  assert.deepEqual(acks, []);
  const sync = createStatsSync({ service: board });
  await sync.init();
  assert.deepEqual(acks, []);
  assert.deepEqual(Object.keys(JSON.parse(data.get('stats-v1')).owners), ['A', 'B', 'C']);
  refuse = 'stats-v1';
  await sync.init();
  assert.deepEqual(acks, []);
  refuse = 'seen:A:stats';
  await sync.init();
  assert.deepEqual(acks, [{ userId: 'B', persisted: true }]);
  refuse = null;
  plugin.deliver('A');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(acks.at(-1), { userId: 'A', persisted: true });
  assert.deepEqual(JSON.parse(data.get('stats-v1')).owners, { C: {} });
});

test('a successful upload finishing after a native deletion keeps it forgotten', async () => {
  const plugin = bridge(), start = Promise.withResolvers(), reply = Promise.withResolvers();
  const board = service({ mulassaSessionPlugin: plugin, rpc(name) {
    if (name === 'merge_stats') { start.resolve(); return reply.promise; }
    if (name === 'my_profile_v2') return { data: [{ alias: 'A' }] };
    return { data: [] };
  } });
  plugin.ackGone = async () => ({});
  let doc = { deviceId: 'device', owners: { A: { practice: { runs: 1, seconds: 2 }, counters: {}, days: [] } } };
  const sync = createStatsSync({ service: board, io: { load: () => structuredClone(doc), save: s => { doc = s; } },
    notices: { load() {}, seen: () => true, forget() {} }, timer: () => 1 });
  await sync.init();
  const send = sync.send();
  await start.promise;
  plugin.session = null;
  plugin.deliver('A');
  assert.deepEqual(doc.owners, {});
  reply.resolve({ data: null });
  await send;
  assert.deepEqual(doc.owners, {});
});

test('a fresh offline identity read after merge_stats refuses A keeps later runs unowned, even after reload', async () => {
  let offline = false, userId = 'A';
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: userId }, access_token: 'synthetic' } } }),
      verifyOtp: async () => ({ data: { user: { id: userId } } }),
    },
    rpc(name) {
      if (name === 'merge_stats') {
        offline = true;
        return { error: { message: 'leaderboard_auth_required' } };
      }
      assert.equal(name, 'my_profile_v2');
      if (offline) throw TypeError('offline');
      return { data: [{ alias: userId }] };
    },
  };
  const run = { kind: 'practice', seconds: 2, date: '2026-11-30' };
  const open = (board = service(client)) => createStatsSync({ service: board,
    notices: { load() {}, seen: () => true, forget() {} }, timer: () => 1 });
  const sync = open();
  await sync.init();
  assert.equal(sync.owner, 'A');
  recordRun(run);
  const stale = loadStats();
  assert.equal(await sync.send(), 'session');
  assert.deepEqual(loadStats().owners, {});
  assert.equal(sync.owner, null);
  recordRun(run);
  const board = service(client), reopened = open(board);
  await reopened.init();
  assert.equal(reopened.owner, null);
  assert.equal(loadStats().owners.A, undefined);
  assert.equal(loadStats().owners.none.practice.runs, 1);
  // Another tab last read the document before the deletion and still has A as its active owner.
  saveStats(stale);
  setStatsOwner('A');
  recordRun(run);
  await reopened.init();
  assert.equal(reopened.owner, null);
  assert.equal(loadStats().owners.A, undefined);
  userId = 'B';
  await reopened.init();
  assert.equal(reopened.owner, 'B');
  assert.equal(loadStats().owners.B.practice.runs, 1);
  userId = 'A';
  offline = false;
  await reopened.init();
  assert.equal(reopened.owner, null, 'a profile read alone cannot reverse a deletion');
  await board.verifyCode('a@example.test', '123456', 'email');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reopened.owner, 'A', 'an explicit verified sign-in can reclaim the id');
  assert.equal(loadStats().owners.A, undefined, 'the old runs stay deleted');
});

test('signing in through Pop lets the reopened main game adopt only the verified owner', async () => {
  let userId = 'A';
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: userId }, access_token: 'synthetic' } } }),
      verifyOtp: async () => ({ data: { user: { id: userId } } }),
    },
    rpc: () => ({ data: [{ alias: userId }] }),
  };
  const openGame = () => createStatsSync({ service: service(client), notices: { load() {}, forget() {} }, timer: () => 1 });
  const first = openGame();
  await first.init();
  recordRun({ kind: 'practice', seconds: 2, date: '2026-11-30' });
  const stale = loadStats();
  first.forget('A');
  saveStats(stale); // another page writes its pre-deletion copy

  const pop = service(client); // no stats listener on this service
  userId = 'B';
  await pop.verifyCode('b@example.test', '123456', 'email');
  userId = 'A';
  const cached = openGame();
  await cached.init();
  assert.equal(cached.owner, null, 'verifying B leaves A blocked');

  await pop.verifyCode('a@example.test', '123456', 'email');
  const reopened = openGame();
  await reopened.init();
  assert.equal(reopened.owner, 'A', 'verification in Pop survives navigation to the main game');
  assert.equal(loadStats().owners.A, undefined, 'reopening A discards the stale runs');
});

test('another tab can replace A after the failed RPC checks its session', async () => {
  let session = { user: { id: 'A' }, access_token: 'token-A' }, failed = false;
  const board = service({
    rpc() { failed = true; return { error: { message: 'leaderboard_auth_required' } }; },
    auth: {
      async getSession() {
        const read = session;
        if (failed) session = { user: { id: 'B' }, access_token: 'token-B' };
        return { data: { session: read } };
      },
      async signOut() { session = null; return {}; }, // SDK acts on the current session
    },
  });
  const events = [];
  board.onAccount(e => events.push(e));
  await assert.rejects(board.setBadge('blue', 'public-A'), { code: 'session' });
  assert.equal(session?.user.id, 'B');
  assert.deepEqual(events, [{ type: 'gone', userId: 'A' }]);
});

for (const trigger of ['init', 'changed']) {
  test(trigger + ' discards a profile read superseded by an acknowledged deletion', async () => {
    const start = Promise.withResolvers(), reply = Promise.withResolvers();
    let notify, acked = false;
    const board = {
      onAccount(listener) { notify = listener; },
      ownerId: async () => 'A',
      profile() { start.resolve(); return reply.promise; },
    };
    const unowned = { counters: {}, practice: { runs: 1, seconds: 2 }, days: [] };
    let doc = { owners: { A: {}, none: structuredClone(unowned) } };
    const sync = createStatsSync({ service: board, io: { load: () => structuredClone(doc), save: s => { doc = s; } },
      notices: { load() {}, forget() {} }, timer: () => 1 });
    const pending = trigger === 'init' ? sync.init() : notify({ type: 'changed' });
    await start.promise;
    notify({ type: 'gone', userId: 'A' }, async () => { acked = true; });
    assert.ok(acked);
    assert.deepEqual(doc.owners, { none: unowned });
    reply.resolve({ alias: 'A' });
    await pending;
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(doc.owners, { none: unowned });
    assert.equal(sync.owner, null);
  });
}

test('bootstrap adopts B while replaying the pending deletion of A', async () => {
  const plugin = bridge();
  plugin.session = { userId: 'B', generation: 2 };
  plugin.gone = ['A'];
  const acks = [];
  plugin.ackGone = async ({ userId }) => acks.push(userId);
  const board = service({ mulassaSessionPlugin: plugin, rpc: () => ({ data: [{ alias: 'B' }] }) });
  let doc = { owners: { A: {} } };
  const sync = createStatsSync({ service: board, io: { load: () => structuredClone(doc), save: s => { doc = s; } },
    notices: { load() {}, forget() {} }, timer: () => 1 });
  await sync.init();
  assert.equal(sync.owner, 'B');
  assert.deepEqual(doc.owners, {});
  assert.deepEqual(acks, ['A']);
});
