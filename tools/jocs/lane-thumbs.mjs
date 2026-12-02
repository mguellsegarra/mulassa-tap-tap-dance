// Draws Lane's collection tiles (found-sheet.js) from the road's own models: public/jocs/lane/found/<kind>.webp and <kind>-s.webp
// (its silhouette, for one not found yet). Run after adding a kind or changing a model:
//   node tools/jocs/lane-thumbs.mjs [--pw=/dir/with/node_modules/playwright]   (default: PLAYWRIGHT_DIR or /tmp/ui-inv-pw)
// The epics' portraits are files like the others: whoever opens the folder sees them (the sheet shows a «?» until found).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url)), OUT = new URL('../../public/jocs/lane/found/', import.meta.url);
const arg = k => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const pw = arg('pw') ?? process.env.PLAYWRIGHT_DIR ?? '/tmp/ui-inv-pw';
const { chromium } = await import(pathToFileURL(join(pw, 'node_modules/playwright/index.mjs')).href);
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ chromiumSandbox: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error(e));
  await page.goto(`${server.resolvedUrls.local[0]}tools/jocs/lane-thumbs.html`);
  const thumbs = await page.waitForFunction(() => window.thumbs, null, { timeout: 120000 }).then(h => h.jsonValue());
  mkdirSync(OUT, { recursive: true });
  for (const [kind, { color, sil }] of Object.entries(thumbs)) {
    writeFileSync(new URL(`${kind}.webp`, OUT), Buffer.from(color.split(',')[1], 'base64'));
    writeFileSync(new URL(`${kind}-s.webp`, OUT), Buffer.from(sil.split(',')[1], 'base64'));
  }
  console.log(`${Object.keys(thumbs).length} kinds in public/jocs/lane/found/`);
} finally { await browser.close(); await server.close(); }
