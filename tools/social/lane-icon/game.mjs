// Run from the checkout root: node tools/social/lane-icon/game.mjs OUT_DIR name:JSON [name:JSON ...]
// A still of the real game page at night (?m0=1000): a run is paused, the road is cleared and set with `things` (road.show,
// lanterns lit as the game lights them), and only the capture page's camera is placed. JSON: { things: [{kind, lane, d, wide?, k?}],
// cam: [x, y, z], look: [x, y, z], fov, town: [down, tall] (world.fitTown, as the home and the social kit set it), size: [w, h] (the shot's pixels; default the icon's 1024 square, [1200, 630] for a link preview), roll (m the drum runs on), moon (false hides it), face (the Mulassa's turn, rad), px (her x, m: a side lane is ±2.3), bou: [x, face, d = 0] (the Bou beside her, as the game builds it; d: metres further up the road), view: [extent, cx, yOff] (keeps the play camera and only crops it,
// as tools/social/lane-campanar/all.mjs's menu stills; cam/look/fov are then ignored) }. d is metres of arc from PLAYER_AT. Still frames measure nothing: NO_LOCK=1 skips
// the shared GPU queue. Served on 127.0.0.1 only.
import { createServer } from 'vite';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { lock } from '../../qa/capture-lib.mjs';
import { stagedLane } from './stage.mjs';

const [out, ...shots] = process.argv.slice(2);
if (!out || !shots.length) throw Error('usage: node tools/social/lane-icon/game.mjs OUT_DIR name:JSON ...');
const { withSandboxedBrowser } = await import(join(homedir(), '.agents/skills/chrome/scripts/sandboxed-browser.mjs'));
if (!process.env.NO_LOCK) await lock();
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
try {
  await server.listen();
  const base = 'http://127.0.0.1:' + server.httpServer.address().port;
  await withSandboxedBrowser({ playwrightFrom: process.env.PW || (() => { throw new Error('set PW to a directory with Playwright installed'); })(),
    minimumChromeVersion: '158.0.8127.108' }, async browser => {
    for (const s of shots) {
      const at = s.indexOf(':'), name = s.slice(0, at), opts = JSON.parse(s.slice(at + 1));
      const [width, height] = opts.size ?? [1024, 1024];
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', console.error);
      await stagedLane(page, base, process.env.M0 ?? 1000); // M0: where the day cycle starts
      await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
      await page.evaluate(o => window.stageIcon(o), opts);
      // the canvas alone, without the HUD over it
      await page.locator('canvas').first().screenshot({ path: join(out, name + '.png') });
      console.log(name);
      await page.close();
    }
  });
} finally { await server.close(); }
