// Film one recipe or render selected slides using the project's deterministic capture tools.
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { recordClips } from '../../../../qa/record-clip.mjs';
import { lock } from '../../../../qa/capture-lib.mjs';
import { exportStories } from '../../export-hq.mjs';

const [mode, ...items] = process.argv.slice(2);
const out = resolve('output/instagram/1.5.0');
const { withSandboxedBrowser } = await import(join(homedir(), '.agents/skills/chrome/scripts/sandboxed-browser.mjs'));
if (process.env.CAPTURE_LOCK === '1' && mode !== 'audio') await lock();
await withSandboxedBrowser({
  playwrightFrom: process.env.PW || (() => { throw new Error('set PW to a directory with Playwright installed'); })(),
  minimumChromeVersion: process.env.MIN_CHROME || '158.0.8127.108',
}, async browser => {
  if (mode === 'audio') {
    const { renderLaneAudio } = await import('./clips/lane-audio.mjs');
    await renderLaneAudio(browser, join(out, 'audio'));
  } else if (mode === 'film') {
    for (const item of items) {
      const recipe = await import(pathToFileURL(resolve(item)).href);
      await recordClips(browser, recipe, join(out, 'clips2'));
    }
  } else if (mode === 'montage') {
    const recipe = await import('./clips/memory-level.mjs');
    for (const id of items) {
      await recordClips(browser, {
        ...recipe,
        prepare: page => recipe.prepare(page, Number(id)),
        clips: [{ ...recipe.clips[0], name: 'm-l' + id }],
      }, join(out, 'clips2'));
    }
  } else if (mode === 'export') {
    for (const n of items) await exportStories(browser, out, pathToFileURL(join(out, 'stories.html')).href, 'ffmpeg', n);
  } else throw Error('Expected audio, film <recipe>, montage <level numbers> or export <slide numbers>');
});
