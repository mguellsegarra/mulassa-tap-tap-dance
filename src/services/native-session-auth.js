// bootstrap is a fresh owner read. Bracket the bearer lookup so a token returned during an
// account switch can never leave the adapter paired with the previous user's id.
export function nativeSessionAuth(plugin) {
  const unavailable = () => Object.assign(new Error('unavailable'), { code: 'unavailable' });
  function deliver(listener, event) {
    const ackGone = event.type === 'gone' ? () => plugin.ackGone({ userId: event.userId }) : undefined;
    listener(event, ackGone);
  }
  async function current(onGone) {
    const shell = await plugin.bootstrap();
    const session = shell?.session;
    if (!(shell?.sessionVersion >= 1) || session !== null &&
      (!session?.userId || !Number.isSafeInteger(session.generation))) throw unavailable();
    if (onGone) for (const userId of shell.gone ?? []) deliver(onGone, { type: 'gone', userId });
    return session;
  }
  async function isCurrent({ userId, generation }) {
    const now = await current();
    return now?.userId === userId && now.generation === generation;
  }
  async function withToken(session, fresh = false) {
    if (!session) return null;
    const { token } = await plugin.sessionToken({ fresh });
    if (!token || !(await isCurrent(session))) throw unavailable();
    return { ...session, token };
  }
  const sheetOnly = () => { throw Object.assign(new Error('native'), { code: 'native' }); };
  return {
    snapshot: async ({ fresh = false } = {}) => withToken(await current(), fresh),
    ownerId: async onGone => (await current(onGone))?.userId ?? null,
    isCurrent,
    signInAnonymously: async () => withToken(await plugin.ensureSession({ reason: 'publish' })),
    signOut: () => plugin.signOut(),
    async reportGone({ userId, generation }) {
      if (await isCurrent({ userId, generation })) await plugin.signOut({ userId, generation, gone: true });
    },
    watch: async listener => { await plugin.addListener('account', event => deliver(listener, event)); return true; },
    changeEmail: sheetOnly, sendSignInCode: sheetOnly, verifyCode: sheetOnly, userOf: sheetOnly,
  };
}
