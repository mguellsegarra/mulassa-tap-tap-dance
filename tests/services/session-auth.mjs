// The session adapter (src/services/session-auth.js) is the only web code that touches supabase-js `auth`: the app's native
// shell will own the session and answer these calls instead (docs/app/native-shell.md, contract 1), and a client in
// `accessToken` mode throws on any `auth` access. Each call must stay exactly what supabase-js was asked before.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sessionAuth } from '../../src/services/session-auth.js';

// 1. Nothing else in the web code reaches into `auth` (a new caller would break the app's sign-in and its board reads)
const root = new URL('../../', import.meta.url).pathname;
const files = dir => readdirSync(join(root, dir), { recursive: true }).filter(f => /\.js$/.test(f)).map(f => join(dir, f));
const offenders = [...files('src'), ...files('packages/plassa/src')]
  .filter(f => !f.endsWith('services/session-auth.js'))
  .filter(f => /\.auth\??\.\w/.test(readFileSync(join(root, f), 'utf8')));
assert.deepEqual(offenders, [], 'supabase.auth is only touched in services/session-auth.js');
// nor reads a raw supabase-js session: callers get the adapter's snapshot, which the native shell can answer too
const rawReaders = [...files('src'), ...files('packages/plassa/src')]
  .filter(f => !f.endsWith('services/session-auth.js') && !f.includes('/dev/'))
  .filter(f => /access_token|\.session\??\.user/.test(readFileSync(join(root, f), 'utf8')));
assert.deepEqual(rawReaders, [], 'raw sessions are read only in services/session-auth.js');

// 2. Each method asks supabase-js exactly what the callers asked before the adapter
const calls = [];
const record = name => (...args) => { calls.push([name, ...args]); return name === 'getSession' ? Promise.resolve({ data: { session: null }, error: null }) : { data: name, error: null }; };
const auth = Object.fromEntries(['getSession', 'onAuthStateChange', 'signInAnonymously', 'signOut', 'updateUser', 'signInWithOtp', 'verifyOtp', 'getUser'].map(n => [n, record(n)]));
const s = sessionAuth({ auth });
assert.equal(await s.snapshot(), null, 'no session: no account');
const listener = () => {};
assert.equal(s.watch(listener), true);
s.signInAnonymously('tok');
s.signOut();
s.changeEmail('a@b.cat');
s.sendSignInCode('a@b.cat', 'tok');
s.verifyCode('a@b.cat', '123456', 'email_change');
s.userOf('jwt');
assert.deepEqual(calls, [
  ['getSession'],
  ['onAuthStateChange', listener],
  ['signInAnonymously', { options: { captchaToken: 'tok' } }],
  ['signOut', { scope: 'local' }], // this device only: the profile and other devices stay signed in
  ['updateUser', { email: 'a@b.cat' }],
  ['signInWithOtp', { email: 'a@b.cat', options: { shouldCreateUser: false, captchaToken: 'tok' } }], // a code never creates an account
  ['verifyOtp', { email: 'a@b.cat', token: '123456', type: 'email_change' }],
  ['getUser', 'jwt'],
]);
assert.equal(sessionAuth({}).watch(listener), false, 'a client that cannot tell is asked again next time');

// 3. The snapshot: one plain value per instant, the address only once confirmed, errors thrown (never read as signed out)
const one = session => sessionAuth({ auth: { getSession: async () => ({ data: { session }, error: null }) } }).snapshot();
assert.deepEqual(await one({ access_token: 'jwt', user: { id: 'u1', is_anonymous: true, email: 'new@b.cat' } }),
  { userId: 'u1', token: 'jwt', anonymous: true, email: '' }, 'a pending address is not the profile\'s');
assert.deepEqual(await one({ access_token: 'jwt', user: { id: 'u2', email: 'a@b.cat', email_confirmed_at: '2026-11-30T10:00:00Z' } }),
  { userId: 'u2', token: 'jwt', anonymous: false, email: 'a@b.cat' });
const unread = sessionAuth({ auth: { getSession: async () => ({ data: { session: null }, error: new Error('storage') }) } });
await assert.rejects(unread.snapshot(), /storage/);
assert.equal(await unread.snapshot({ lenient: true }), null, 'lenient: an error the SDK reports reads as no session');
await assert.rejects(sessionAuth({ auth: { getSession: async () => { throw new Error('crash'); } } }).snapshot({ lenient: true }), /crash/, 'a rejected read is never a sign-out');
assert.deepEqual(await sessionAuth({ auth: { signInAnonymously: async () => ({ data: { session: { access_token: 'g', user: { id: 'g1', is_anonymous: true } } }, error: null }) } }).signInAnonymously('t'),
  { userId: 'g1', token: 'g', anonymous: true, email: '' }, 'a new guest comes back as a snapshot');
console.log('session adapter: the only door to supabase auth, same calls as before ok');
