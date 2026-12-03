// Run from the checkout root. The default stages every output outside the checkout.
// --apply copies only the finished deliverables. PW names a trusted Playwright installation.
import { createServer } from 'vite';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { lock } from '../../qa/capture-lib.mjs';
import { recordClips } from '../../qa/record-clip.mjs';
import { exportStories } from '../instagram/export-hq.mjs';
import { stagedLane, OG_SHOTS } from '../lane-icon/stage.mjs';

const menuOnly = process.argv.includes('--menu-only');
const apply = process.argv.includes('--apply');
if (process.argv.slice(2).some(arg => !['--menu-only', '--apply'].includes(arg))) throw Error('usage: node tools/social/lane-campanar/all.mjs [--apply] [--menu-only]');
const scratch = mkdtempSync(join(tmpdir(), 'lane-campanar-'));
const menu = 'public/jocs/menu', og = 'tools/social/og', ig = 'output/instagram/1.5.0';
const path = name => join(scratch, name);
for (const dir of [menu + '/video', menu + '/cards', menu + '/hero', og, ig, 'src/brand']) mkdirSync(path(dir), { recursive: true });
console.log(scratch);
const start = Date.now();
const { withSandboxedBrowser } = await import(join(homedir(), '.agents/skills/chrome/scripts/sandboxed-browser.mjs'));
await lock();
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
try {
  await server.listen();
  process.env.PORT = String(server.httpServer.address().port);
  const base = 'http://127.0.0.1:' + process.env.PORT;
  const url = base + '/tools/social/lane-campanar/scene.html?m0=0';
  const recipe = await import('../../qa/clips/lane.mjs');
  await withSandboxedBrowser({ playwrightFrom: process.env.PW || (() => { throw new Error('set PW to a directory with Playwright installed'); })(),
    minimumChromeVersion: '158.0.8127.108' }, async browser => {
    // Each shot keeps the game camera's pose and angle, only zooming/cropping via setViewOffset.
    // Cards render at 900x900 (desktop tower fit, fov 52) and center-crop to 720x900 (4:5) so the
    // cross clears cover-crop + NOU! sash while the Mulassa stays above the lower-third name band.
    // Hero places the subject at 71% across 3600x1350 (8:3) so the left 45% text column stays calm.
    const MENU_SHOTS = [
      { kind: 'cards', width: 900, height: 900, cropX: 90, cropWidth: 720, quality: 84, extent: 1.58, cx: .5, yOff: -.086 },
      { kind: 'hero', width: 3600, height: 1350, cropX: 0, cropWidth: 3600, quality: 80, extent: 1.2, cx: .71, yOff: .002 },
    ];
    for (const { kind, width, height, cropX, cropWidth, quality, extent, cx, yOff } of MENU_SHOTS) {
      const page = await browser.newPage({ viewport: { width, height } });
      // the Gegants ahead, the Mulassa and the Bou side by side between them (the owner, 2 Dec 2026); view: the play
      // camera's pose and angle, only zoomed and cropped (lane-icon/stage.mjs)
      await stagedLane(page, base);
      await page.evaluate(view => window.stageIcon({ things: [{ kind: 'gegant', lane: 0, d: 2.5 }, { kind: 'geganta', lane: 2, d: 2.5 }],
        px: -.65, bou: [.65, 0], view }), [extent, cx, yOff]);
      await page.addStyleTag({ content: recipe.css });
      await page.screenshot({ path: path(menu + '/' + kind + '/lane.jpg'), quality,
        clip: { x: cropX, y: 0, width: cropWidth, height } });
      await page.close();
    }
    if (menuOnly) return;
    for (const [shot, file, quality] of [['wide', og + '/lane-run.jpg', 85], ['square', og + '/lane-run-1x1.jpg', 85]]) {
      const opts = OG_SHOTS[shot], [width, height] = opts.size;
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', console.error);
      await stagedLane(page, base);
      await page.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
      await page.evaluate(o => window.stageIcon(o), opts);
      const png = await page.locator('canvas').first().screenshot();
      execFileSync('uv', ['run', '--with', 'pillow', 'python', '-c',
        'from PIL import Image; import sys; Image.open(sys.stdin.buffer).convert("RGB").save(sys.argv[1], quality=int(sys.argv[2]), optimize=True, progressive=True)',
        path(file), String(quality)], { input: png });
      await page.close();
    }
    await recordClips(browser, { ...recipe, url: base + '/jocs/lane/?autoplay&mute' }, path(menu + '/video'));
    await exportStories(browser, path('frames'), url, 'ffmpeg');
  });
  if (menuOnly) {
    for (const kind of ['cards', 'hero']) {
      const file = menu + '/' + kind + '/lane.jpg';
      if (apply) copyFileSync(path(file), file);
      console.log(apply ? resolve(file) : path(file));
    }
  } else {
    const reel = ig + '/lane-campanar.mp4';
    execFileSync('ffmpeg', ['-loglevel','error','-i',path('frames/lane-campanar.mp4'),'-i','src/jocs/games/lane/menu-music.mp3',
      '-map','0:v','-map','1:a','-c:v','copy','-af','loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st=9:d=1',
      '-ar','48000','-c:a','aac','-b:a','192k','-t','10','-movflags','+faststart',path(reel)]);
    // Mirror the builder's relative paths so its public outputs also stay in scratch.
    copyFileSync(og + '/build.py', path(og + '/build.py'));
    for (const f of ['src/brand/mulassa.svg','public/fonts']) symlinkSync(resolve(f), path(f));
    execFileSync('python3', [path(og + '/build.py'),'og-lane','og-lane-1x1'], {stdio:'inherit'});
    execFileSync('uv',['run','--with','pillow','python','tools/social/lane-campanar/sheet.py',scratch], {stdio:'inherit'});
    const files = [menu+'/cards/lane.jpg',menu+'/hero/lane.jpg',...readdirSync(path(menu+'/video')).map(n=> menu+'/video/'+n),
      og+'/lane-run.jpg',og+'/lane-run-1x1.jpg','public/og-lane.jpg','public/og-lane-1x1.jpg',reel,ig+'/lane-contact.png'];
    for (const f of files) {
      if (apply) { mkdirSync(dirname(f),{recursive:true}); copyFileSync(path(f), f); }
      console.log(apply ? resolve(f) : path(f));
    }
  }
  console.log(Math.round((Date.now()-start)/1000), 'seconds');
} finally { await server.close(); }
