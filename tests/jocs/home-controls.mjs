// Browser regression probes for the games' home buttons. Run with the inventory's JOCS_URL,
// PW_PROJECT (trusted Playwright installation) and CHROME_MIN (current stable security floor).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LEVELS } from '../../src/jocs/games/memory/figures.js';

// At 320 px a guest profile used to reserve room for hidden statistics, and an empty
// leaderboard left a hidden pagination row taking up the middle of the sheet.
async function checkLaneSheets(page, origin) {
  await page.route(/\/ranking-mock\.js(?:\?.*)?$/, route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('original')) return route.continue();
    url.searchParams.set('original', '1');
    return route.fulfill({ contentType: 'text/javascript', body:
      `export * from ${JSON.stringify(url.href)}; export const board = async () => [];` });
  });
  await page.goto(origin + '/jocs/lane/?mute&mock&lang=ca');
  await page.locator('#boot').waitFor({ state: 'hidden' });
  await page.locator('#tap-start').press('Enter');
  await page.locator('body:not(.sp-home):not(.sp-in)').waitFor();
  await page.locator('#settings').click();
  await page.locator('#settings-profile').click();
  const profileGap = await page.locator('#account-menu:modal').evaluate(sheet =>
    sheet.getBoundingClientRect().bottom - sheet.querySelector('[data-privacy-open]').getBoundingClientRect().bottom);
  await page.locator('#account-close').click();
  await page.locator('#settings-menu:modal #settings-ok').click();
  await page.locator('#menu-best').click();
  const words = JSON.parse(readFileSync(new URL('../../src/jocs/games/lane/locales/ca.json', import.meta.url)));
  const note = page.getByText(words['rank.empty'], { exact: true });
  await note.waitFor();
  const imbalance = await note.evaluate(el => {
    const sheet = el.closest('.board-sheet'), box = el.getBoundingClientRect();
    const above = box.top - sheet.querySelector('h2').getBoundingClientRect().bottom;
    const below = sheet.querySelector('#board-close').getBoundingClientRect().top - box.bottom;
    return Math.abs(above - below);
  });
  assert.ok(profileGap >= 0 && profileGap <= 44, `guest profile has ${profileGap}px below its last action`);
  assert.ok(imbalance <= 16, `empty board's gaps differ by ${imbalance}px`);
}

const { JOCS_URL, PW_PROJECT, CHROME_MIN } = process.env;
if (!JOCS_URL || !PW_PROJECT || !CHROME_MIN) {
  console.log('home-controls: browser probe skipped (set JOCS_URL, PW_PROJECT and CHROME_MIN)');
} else {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(JOCS_URL).hostname));
  const launcher = join(homedir(), '.agents/skills/chrome/scripts/sandboxed-browser.mjs');
  const { withSandboxedBrowser } = await import(pathToFileURL(launcher));
  const dice = readFileSync(new URL('../../packages/plassa/src/dice-icon.html', import.meta.url), 'utf8');
  await withSandboxedBrowser({ playwrightFrom: PW_PROJECT, minimumChromeVersion: CHROME_MIN }, async browser => {
    const failures = [];
    const agents = ['iPhone Version/18.0 Mobile Safari/604.1', 'Android 14; wv) Instagram'];
    for (const userAgent of agents) for (const lang of ['ca', 'de', 'ja']) {
      const page = await browser.newPage({ viewport: { width: 320, height: 568 }, userAgent });
      try {
        await page.route('**/*', r => r.request().url().startsWith(JOCS_URL + '/') ? r.continue() : r.abort());
        await page.goto(JOCS_URL + '/jocs/?mute&mock&lang=' + lang, { waitUntil: 'commit' });
        await page.locator('#games-install').click({ timeout: 5000 });
        const modal = page.locator('#install-steps-menu:modal');
        await modal.waitFor({ timeout: 1500 });
        await page.evaluate(() => Promise.allSettled(document.querySelector('#games-menu').getAnimations().map(a => a.finished)));
        await page.locator('#install-steps-ok').click({ timeout: 1500 });
        assert.equal(await modal.count(), 0, 'OK closes the install dialog');
      } catch (e) { failures.push(userAgent + ' ' + lang + ': ' + e.message.split('\n')[0]); }
      finally { await page.context().close(); }
    }
    assert.deepEqual(failures, []);
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
    try {
      await page.route('**/*', r => r.request().url().startsWith(JOCS_URL + '/') ? r.continue() : r.abort());
      await page.addInitScript(n => localStorage.setItem('memory-levels-done', n), LEVELS.length);
      await page.goto(JOCS_URL + '/jocs/memory/?mute&mock&lang=ca');
      await page.locator('#tap-start').press('Enter');
      assert.equal(await page.locator('#play-label').innerText(), 'Tria un nivell');
      assert.equal(await page.locator('#home-levels').isHidden(), true);
      assert.equal(await page.locator('#home-free svg').evaluate((svg, source) =>
        svg.isEqualNode(new DOMParser().parseFromString(source, 'text/html').querySelector('svg')), dice), true);
      await page.locator('body:not(.sp-home):not(.sp-in)').waitFor();
      await page.locator('#play').press('Enter');
      await page.locator('#levels-menu .level-tile').first().waitFor();
      await checkLaneSheets(page, JOCS_URL);
    } finally { await page.context().close(); }
  });
}
