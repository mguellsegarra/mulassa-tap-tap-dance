// A game's all-time board (docs/jocs/pop-ranking.md, docs/jocs/lane-ranking.md). The player's name and session are
// mulassa.cat's: the same Supabase client and stored session (services/supabase-client.js). A run goes whole to the game's
// <game>-score function, which plays it again and records its own score. A run made without a name waits here until there is
// one. Loaded only when needed. game: its RPCs (my_<game>, get_<game>_board, get_<game>_player), function and kept run;
// scoreOf(body): what a kept run is measured by (a better one replaces it).
import { getClient } from '../../services/supabase-client.js';
import { store } from '#plassa/storage.js';

const fail = code => Object.assign(new Error(code), { code });
async function client() {
  const c = await getClient();
  const { data } = await c.auth.getSession();
  return { c, signed: !!data.session, uid: data.session?.user.id ?? null, token: data.session?.access_token ?? null };
}
async function rpc(c, name, args) {
  const { data, error } = await c.rpc(name, args);
  if (error) throw fail('unavailable');
  return data;
}

export function rankingService(game, scoreOf) {
  const PENDING = `${game}-pending`; // the best run made with no name yet (or offline): sent once there is one
  const pending = () => { try { return JSON.parse(store.get(PENDING)) || null; } catch { return null; } };
  // the kept run becomes the signed-in account's as it goes out; one kept by another account gives way to this run
  function claim(body, uid) {
    const p = pending();
    if (p?.owner && p.owner !== uid) store.set(PENDING, JSON.stringify({ ...body, owner: uid }));
    else if (p && !p.owner && p.v === body.v && p.seed === body.seed) store.set(PENDING, JSON.stringify({ ...p, owner: uid }));
  }
  function unclaim(body, uid) {
    const p = pending();
    if (p && p.owner === uid && p.v === body.v && p.seed === body.seed) {
      const { owner: _, ...rest } = p;
      store.set(PENDING, JSON.stringify(rest));
    }
  }
  return {
    pending,
    forget: () => store.remove(PENDING),
    keep(run) {
      const old = pending();
      if (!old || old.v !== run.v || scoreOf(run) > scoreOf(old)) store.set(PENDING, JSON.stringify(run)); // an older version's never passes
    },
    // the player's name on the boards (null: none), whether somebody else has it now (released: mulassa.cat renames it), and
    // their best and place here (null: not on it)
    async me() {
      const { c, signed } = await client();
      if (!signed) return { name: null, released: false, place: null };
      const [profile, rows] = await Promise.all([rpc(c, 'my_profile_v2'), rpc(c, `my_${game}`)]);
      const p = profile?.[0], row = rows?.[0];
      return { name: p && !p.released ? p.alias : null, released: !!p?.released, place: row ? { score: row.score, position: Number(row.position), public_id: p?.public_id } : null };
    },
    // a page of the board by row index (board-pages.js); the server gives 50 at most
    async board(offset = 0, limit = 50) {
      const { c } = await client();
      return (await rpc(c, `get_${game}_board`, { p_offset: offset, p_limit: limit })).map(r => ({ ...r, position: Number(r.position) }));
    },
    // a player's card by the public id the board shows, or null
    async player(publicId) {
      const { c } = await client();
      const row = (await rpc(c, `get_${game}_player`, { p_public_id: publicId }))?.[0];
      return row ? { ...row, position: Number(row.position), runs: Number(row.runs) } : null;
    },
    // → { score, best, improved, position }; throws { code }: 'noname', 'released', '<game>_rate_limited', '<game>_seed_used', 'unavailable'…
    async publish(run) {
      const { c, uid, token } = await client();
      const { owner, ...body } = run;
      if (owner && owner !== uid) throw fail('owner'); // kept under another account on this device: never sent under this one
      if (!uid || !token) throw fail('noname');
      claim(body, uid);
      // Pin the checked session: the SDK may read a different account before sending.
      const { data, error } = await c.functions.invoke(`${game}-score`, { body, headers: { Authorization: `Bearer ${token}` } });
      if (!error) return data;
      const code = (await error.context?.json?.().catch(() => null))?.error ?? 'unavailable';
      if (code === 'authentication_required' || code === 'leaderboard_auth_required') {
        if (!owner) unclaim(body, uid);
        throw fail('noname');
      }
      if (code === `${game}_profile_required`) {
        // Both «no profile row yet» and «released name» raise <game>_profile_required: check which one this session has.
        if ((await client()).uid !== uid) throw fail('unavailable');
        const { data: profile, error: profErr } = await Promise.resolve().then(() => c.rpc('my_profile_v2')).catch(() => ({ error: {} }));
        if ((await client()).uid !== uid) throw fail('unavailable');
        if (profErr) {
          if (String(profErr.message ?? '').includes('leaderboard_auth_required')) {
            if (!owner) unclaim(body, uid);
            throw fail('noname');
          }
          throw fail('unavailable');
        }
        const p = profile?.[0];
        if (p?.released) throw fail('released');
        if (!p) { if (!owner) unclaim(body, uid); throw fail('noname'); }
        throw fail('unavailable');
      }
      throw fail(code);
    },
  };
}
