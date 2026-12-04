// Exercise the page's clock through the HUD, including a resume delivered before the first frame after sleep.
import assert from 'node:assert/strict';

export async function checkLanePause(browser, url, pageOptions) {
  const page = await browser.newPage(pageOptions);
  try {
    await page.clock.install();
    // iOS's audio session (Chromium has none): with it page-audio.js takes a paused run for a silent page
    await page.addInitScript(() => { if (!navigator.audioSession) Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }); });
    await page.goto(url);
    await page.locator('#boot').waitFor({ state: 'hidden' });
    const canvas = page.locator('#game'), buffer = await canvas.evaluate(c => [c.width, c.height]);
    await page.locator('#tap-start').click({ force: true });
    await page.locator('#play').waitFor();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate(() => document.getElementById('play').click());
    await page.clock.runFor(250);
    const road = await canvas.evaluate(c => {
      const gl = c.getContext('webgl2'), box = c.getBoundingClientRect();
      return { viewport: [...gl.getParameter(gl.VIEWPORT)], fillsWindow: box.width === innerWidth && box.height === innerHeight };
    });
    assert.deepEqual(road, { viewport: [0, 0, ...buffer], fillsWindow: true }, 'the run fills the original framebuffer and window');
    const metres = () => page.locator('#dist-n').textContent();
    const before = await metres();
    assert.ok(Number(before) > 0, 'the run is moving before pause');
    await page.evaluate(() => {
      document.getElementById('pause').click();
      setTimeout(() => document.getElementById('resume').click(), 30000);
    });
    // One paused frame queues the next frame after the resume timer. Both are delivered on wake.
    await page.clock.runFor(32);
    await page.clock.fastForward(29968);
    assert.ok(await page.locator('#pause-menu').isHidden(), 'the run resumed');
    assert.equal(await metres(), before, 'the first frame charges no metres for time spent paused');
    await page.clock.runFor(250);
    assert.ok(Number(await metres()) > Number(before), 'subsequent frames advance the run');

    // Window blur (iOS Control Centre / Low Power Mode toggle): document.hidden stays false and hasFocus() may stay true.
    const atBlur = await metres();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.deepEqual(await page.evaluate(() => ({
      hidden: document.getElementById('pause-menu').hidden,
      unasked: document.getElementById('pause-menu').hasAttribute('data-unasked'),
    })), { hidden: false, unasked: true }, 'window blur auto-pauses with the unasked pause sheet');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.clock.runFor(500);
    assert.ok(await page.locator('#pause-menu').isVisible(), 'focus does not auto-resume after blur');
    assert.equal(await metres(), atBlur, 'run stays frozen while auto-paused');
    await page.evaluate(() => { setTimeout(() => document.getElementById('resume').click(), 5000); });
    await page.clock.runFor(32);
    await page.clock.fastForward(4968);
    assert.ok(await page.locator('#pause-menu').isHidden(), 'explicit resume closes pause sheet after blur');
    assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback', 'Continua wakes the sound as a run, not as a silent paused page (iOS)');
    assert.equal(await metres(), atBlur, 'no metres jump on first frame after blur-pause resume');
    await page.clock.runFor(150);
    assert.ok(Number(await metres()) > Number(atBlur), 'run advances normally after blur-pause resume');

    // App switch / screen lock: visibilitychange hidden auto-pauses and returning visible does not auto-resume.
    const atHide = await metres();
    await page.evaluate(() => {
      let isHidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => isHidden });
      document.dispatchEvent(new Event('visibilitychange'));
      isHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    await page.clock.runFor(500);
    assert.ok(await page.locator('#pause-menu').isVisible(), 'visibilitychange hidden pauses and stays paused on return');
    assert.equal(await metres(), atHide, 'no metres advance while paused by visibilitychange');
    await page.evaluate(() => document.getElementById('resume').click());
    await page.clock.runFor(150);
    assert.ok(Number(await metres()) > Number(atHide), 'run resumes after visibilitychange pause');

    // «Torna a jugar» from the end sheet: the new run's tap wakes the sound as a run, not as the silent end sheet (iOS)
    for (let i = 0; i < 120 && await page.locator('#end-menu').isHidden(); i++) await page.clock.runFor(500);
    assert.ok(await page.locator('#end-menu').isVisible(), 'the unplayed run ends');
    await page.clock.runFor(1000); // past the sheet's arming (backdrop.js)
    await page.evaluate(() => document.getElementById('again').click());
    await page.clock.runFor(250);
    assert.ok(await page.locator('#end-menu').isHidden(), 'Torna a jugar starts a run');
    assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback', 'Torna a jugar keeps the run\'s audio session');

    // pagehide (bfcache / navigation) also auto-pauses.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.ok(await page.locator('#pause-menu').isVisible(), 'pagehide auto-pauses');
  } finally { await page.close(); }
}
