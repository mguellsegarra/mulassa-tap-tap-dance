// Run from the checkout root: node tools/social/lane-icon/render.mjs OUT_DIR name:query [name:query ...]
// Each shot is a 1024 square PNG of scene.html?<query>, served on 127.0.0.1 only.
import { createServer } from 'vite';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { lock } from '../../qa/capture-lib.mjs';

const [out, ...shots] = process.argv.slice(2);
if (!out || !shots.length) throw Error('usage: node tools/social/lane-icon/render.mjs OUT_DIR name:query ...');
const { withSandboxedBrowser } = await import(join(homedir(), '.agents/skills/chrome/scripts/sandboxed-browser.mjs'));
// Still frames measure nothing: NO_LOCK=1 skips the shared GPU queue.
if (!process.env.NO_LOCK) await lock();
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
try {
  await server.listen();
  const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/tools/social/lane-icon/scene.html?m0=1000&';
  await withSandboxedBrowser({ playwrightFrom: process.env.PW || (() => { throw new Error('set PW to a directory with Playwright installed'); })(),
    minimumChromeVersion: '158.0.8127.108' }, async browser => {
    for (const s of shots) {
      const [name, query = ''] = s.split(':');
      const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
      page.on('pageerror', console.error);
      await page.goto(base + query);
      await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
      console.log(name, JSON.stringify(await page.evaluate(() => window.ready)));
      await page.screenshot({ path: join(out, name + '.png') });
      await page.close();
    }
  });
} finally { await server.close(); }
