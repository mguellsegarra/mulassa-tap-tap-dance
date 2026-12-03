// Lane's board and ⚙: the public board (src/jocs/ranking/ui.js; lane-score replays a run) and Configuració (settings.js:
// mulassa.cat's sheets and code), each a chunk loaded when needed. main.js says when a run ends and when the home shows.
import { RUN_VERSION } from './run.js';
import { setupRankingUI, RANKING, SUPABASE } from '../../ranking/ui.js';
import { settingsChunk } from '../../settings-chunk.js';

export { RANKING };
// loaded at the boot (main.js), opened by a tap on ⚙
let onSettings = null;
const loadSettings = settingsChunk('lane', () => import('./settings.js'));
export const settings = () => loadSettings().then(m => { onSettings?.(m); onSettings = null; return m; });

// raiseBest(n): this device's best when the board's is higher → the board's UI (publish, sync, endScreen, escape)
export function setupAccount({ t, raiseBest }) {
  const $ = id => document.getElementById(id);
  const rankingUI = setupRankingUI({
    game: 'lane', t, raiseBest,
    service: () => (SUPABASE ? import('./ranking.js') : import('./ranking-mock.js')),
    body: r => ({ v: RUN_VERSION, seed: r.seed, ticks: r.ticks, moves: [...r.log], metres: r.metres }),
    runLine: b => [t('end.metres', { m: b.metres })],
    focusBack: () => ($('menu-top').hidden ? $('menu-best') : $('menu-top-head')).focus({ focusVisible: false }),
    askName: run => settings().then(m => m.promptName(run, rankingUI.named), () => {}),
  });
  onSettings = m => m.onAccount?.(rankingUI.accountChanged);
  $('menu-best').hidden = !RANKING;
  $('settings').addEventListener('click', () => settings().then(m => m.openSettings(() => $('settings').focus({ focusVisible: false })), () => {}));
  // a run with no name for the board: the profile's own steps here, then the kept run goes
  $('end-name').addEventListener('click', e => {
    const a = e.currentTarget;
    e.preventDefault();
    const run = a.dataset.kind === 'create' ? rankingUI.runLine() : null;
    settings().then(m => m.openProfile(a.dataset.kind, rankingUI.named, run), () => { location.href = a.href; }); // the chunk failed: mulassa.cat's sheet
  });
  return rankingUI;
}
