// The Supabase client, made once on first use (the SDK is a lazy import): this browser's session persists only where
// localStorage works.
const env = import.meta.env ?? {};
let clientPromise;
export async function buildSessionClient(createClient) {
  const cap = globalThis.Capacitor;
  const plugin = cap?.isNativePlatform?.() && cap.Plugins?.Mulassa;
  if (plugin) {
    // Android without document-start injection must resolve ownership before the SDK can open storage.
    let shell = globalThis.__mulassaShell;
    if (!shell && plugin.bootstrap) {
      try { shell = await plugin.bootstrap(); }
      catch (e) { if (e?.code !== 'UNIMPLEMENTED') throw e; } // older Capacitor proxies expose absent methods
    }
    if (shell?.sessionVersion >= 1) {
      const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        accessToken: async () => (await plugin.sessionToken({ fresh: false })).token,
      });
      c.mulassaSessionPlugin = plugin;
      return c;
    }
  }
  let storage, persistent = false;
  try {
    storage = globalThis.localStorage;
    const key = 'mulassa-storage-probe'; storage.setItem(key, '1'); storage.removeItem(key);
    persistent = true;
  } catch { storage = undefined; }
  const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: persistent, storage, storageKey: 'mulassa-leaderboard-session', detectSessionInUrl: false },
  });
  c.mulassaPersistentStorage = persistent;
  return c;
}
export async function getClient() {
  if (!clientPromise) clientPromise = import('@supabase/supabase-js').then(({ createClient }) => buildSessionClient(createClient))
    .catch(error => { clientPromise = null; throw error; });
  return clientPromise;
}
