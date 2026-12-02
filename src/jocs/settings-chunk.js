// A game's ⚙ chunk (its settings.js, on src/jocs/settings.js), loaded at the boot and opened by a tap. A chunk that cannot load
// (a page from before a deploy, the dev server restarted) is reported and the page reloads, once; anything else that fails in it
// is reported (the sheet would otherwise just not open).
import { errors } from '#plassa/errors.js';

export const settingsChunk = (game, load) => () => load().catch(e => {
  errors.capture(e, { game, where: 'settings' });
  if (!/dynamically imported module|Importing a module script failed|error loading/i.test(String(e?.message))) throw e;
  let again = false;
  try { again = !sessionStorage.getItem(`${game}-settings-reload`); sessionStorage.setItem(`${game}-settings-reload`, '1'); } catch { /* no storage: no reload loop either */ }
  if (again) location.reload();
  throw e;
});
