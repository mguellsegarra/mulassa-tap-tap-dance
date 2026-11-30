import { nativeSessionAuth } from './native-session-auth.js';

// The player's Supabase session: the one place web code touches supabase-js `auth`. With the adapter active the native shell owns the
// session (docs/app/native-shell.md, contract 1: a client in `accessToken` mode has no `auth` at all) and answers these same
// calls, so leaderboard.js, leaderboard-code.js and Pop's ranking.js never change. Sessions come out as snapshots; the other
// actions return what supabase-js returns ({ data, error }), so the callers keep their own error handling.
// The account at one instant, as a plain value the native shell can answer too: { userId, token, anonymous, email (only
// once confirmed: a pending change is not the profile's) }, or null with no session. A caller pins what it sends to one
// snapshot, so a switch in between never sends one account's request with another's token.
const account = s => s ? { userId: s.user?.id ?? null, token: s.access_token ?? null, anonymous: s.user?.is_anonymous === true,
  email: (s.user?.email_confirmed_at && s.user.email) || '' } : null;
export const sessionAuth = c => c.mulassaSessionPlugin ? nativeSessionAuth(c.mulassaSessionPlugin) : ({
  // lenient: a session the SDK reports it could not read counts as none (Pop and the guest cleanup always read it so);
  // a rejected read still throws for every caller
  async snapshot({ lenient = false } = {}) {
    const { data, error } = await c.auth.getSession();
    if (error) { if (lenient) return null; throw error; }
    return account(data.session);
  },
  // false when the client cannot tell (a test double): the caller asks again next time
  watch: listener => Boolean(c?.auth?.onAuthStateChange && (c.auth.onAuthStateChange(listener), true)),
  // a new guest's snapshot, or null when the server gave no session; its error is thrown
  async signInAnonymously(captchaToken) {
    const { data, error } = await c.auth.signInAnonymously({ options: { captchaToken } });
    if (error) throw error;
    return account(data?.session);
  },
  signOut: () => c.auth.signOut({ scope: 'local' }),
  changeEmail: email => c.auth.updateUser({ email }),
  sendSignInCode: (email, captchaToken) => c.auth.signInWithOtp({ email, options: { shouldCreateUser: false, captchaToken } }),
  verifyCode: (email, token, type) => c.auth.verifyOtp({ email, token, type }),
  userOf: accessToken => c.auth.getUser(accessToken),
});
