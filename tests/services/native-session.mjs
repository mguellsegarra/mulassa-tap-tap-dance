// Drive the first client construction through Pop, including an Android WebView awaiting its shell.
import assert from 'node:assert/strict';
import { viteLoad } from '../jocs/pop-ssr.mjs';

const memory = new Map();
globalThis.localStorage = { getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
const gate = Promise.withResolvers();
let session = { userId: 'A', anonymous: true, email: '', generation: 1 };
let requestedFresh;
let bootstrap = () => gate.promise, offline = false, event, sent = 0;
const plugin = {
  bootstrap: () => bootstrap(),
  async sessionToken({ fresh }) {
    requestedFresh = fresh;
    if (offline) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    return { token: session ? 'synthetic' : null };
  },
  async ensureSession({ reason }) { assert.ok(reason); return session; },
  async signOut() { session = null; return {}; },
  addListener(name, fn) { assert.equal(name, 'account'); event = fn; return Promise.resolve({ remove() {} }); },
};
globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { Mulassa: plugin } };
let options;
const createTestClient = (_, __, opts) => {
  options = opts;
  return { get auth() { assert.fail('native client touched auth'); }, functions: { invoke() { sent++; return { data: 1 }; } } };
};
const { load, close } = await viteLoad({ '../../../services/supabase-client.js': 'export const getClient = () => globalThis.__nativeClient;' });
try {
  const { buildSessionClient } = await import('../../src/services/supabase-client.js');
  const { sessionAuth } = await load('../../../services/session-auth.js');
  const { keep, pending, publish } = await load('ranking.js');
  const client = buildSessionClient(createTestClient);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(options, undefined, 'ownership before SDK construction');
  const shell = () => ({ sessionVersion: 1, session });
  bootstrap = shell;
  gate.resolve(shell());
  globalThis.__nativeClient = await client;
  const s = sessionAuth(globalThis.__nativeClient);
  assert.deepEqual(Object.keys(options), ['accessToken']);
  assert.equal(await options.accessToken(), 'synthetic');
  assert.equal(requestedFresh, false);
  assert.deepEqual(await s.snapshot(), { ...session, token: 'synthetic' });
  assert.deepEqual(await s.signInAnonymously(), { ...session, token: 'synthetic' });
  for (const name of ['changeEmail', 'sendSignInCode', 'verifyCode', 'userOf'])
    await assert.rejects(async () => s[name](), { code: 'native' });
  let watched;
  await s.watch(e => { watched = e; });
  const changed = { type: 'changed', userId: 'A', prevUserId: null, generation: 1 };
  event(changed);
  assert.deepEqual(watched, changed);
  offline = true;
  assert.equal(await s.ownerId(), 'A', 'offline runs still belong to their owner');
  await assert.rejects(s.snapshot({ lenient: true }), { code: 'unavailable' });
  await assert.rejects(options.accessToken(), { code: 'unavailable' });
  offline = false;
  keep({ seed: 7, v: 6, points: 10 });
  let reads = 0;
  bootstrap = () => {
    if (++reads === 3) session = { ...session, generation: 2 };
    return shell();
  };
  await assert.rejects(publish(pending()), { code: 'owner' });
  assert.equal(pending().owner, undefined);
  assert.equal(sent, 0);
  await publish(pending());
  assert.equal(requestedFresh, true);
  assert.equal(pending().owner, 'A');
  assert.equal(sent, 1);
  await s.signOut();
  assert.equal(await s.snapshot(), null);
  // A previous binary, and a website even if something wrote a shell-shaped global, keep SDK auth.
  const webOptions = { auth: { persistSession: true, storage: globalThis.localStorage,
    storageKey: 'mulassa-leaderboard-session', detectSessionInUrl: false } };
  globalThis.__mulassaShell = { covers: [] };
  assert.equal((await buildSessionClient(createTestClient)).mulassaPersistentStorage, true);
  assert.deepEqual(options, webOptions);
  delete globalThis.Capacitor;
  globalThis.__mulassaShell = shell();
  await buildSessionClient(createTestClient);
  assert.deepEqual(options, webOptions);
} finally { await close(); }
