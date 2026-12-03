// Mulassa Memory's footage of any level for the 1.5.0 round 2 (tools/qa/record-clip.mjs), 9:16 at the story's size.
// The selector clip's bot (tools/qa/clips/memory.mjs) generalised: it knows the deck (game.js routed in this browser only),
// so every turn is a pair, and it starts tapping at once (no still board first: each piece starts on action).
// The level and the pace come from the environment, as record-clip.mjs takes one recipe per run:
//   MEMORY_LEVEL=<0-7> (levels.js order) MEMORY_NAME=<clip name> MEMORY_SECONDS=<s> MEMORY_PACE=<1 = the selector's pace>
//   MEMORY_PAD='<#page padding>' (where the board sits in the 1080×1920 frame; the titles go in the room left)
//   node tools/qa/record-clip.mjs tools/social/instagram/campaigns/1.5.0/clips/memory-level.mjs --out=output/instagram/1.5.0/clips
const env = process.env, LEVEL = Number(env.MEMORY_LEVEL ?? 1), PACE = Number(env.MEMORY_PACE ?? 1);
export const url = `http://localhost:${env.PORT ?? 5178}/jocs/memory/?mute`;
export const seconds = Number(env.MEMORY_SECONDS ?? 16);
export const css = '#hud, .cover { visibility: hidden !important; } #rotate { display: none !important; }';
export const crf = 16;
export const clips = [{ name: env.MEMORY_NAME ?? `memory-l${LEVEL}`, viewport: [1080, Number(env.MEMORY_H ?? 1920)] }];
export async function prepare(page, level = LEVEL) {
  await page.route(/\/src\/jocs\/games\/memory\/game\.js/, async route => {
    const res = await route.fetch(), body = await res.text();
    if (!body.includes('  return game;\n}')) throw new Error('memory clip: createGame changed, update the recipe');
    await route.fulfill({ response: res, body: body.replace('  return game;\n}', '  return (window.__clipGame = game);\n}') });
  });
  await page.evaluate(() => localStorage.setItem('memory-levels-done', '7')); // eight levels selectable, with the home level picker still visible
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
  await page.addStyleTag({ content: `#page { padding: ${env.MEMORY_PAD ?? '34vh 4vw 12vh'} !important; }` });
  for (const id of ['tap-start', 'home-levels']) { await page.waitForSelector(`#${id}`, { state: 'visible' }); await page.click(`#${id}`, { force: true }); }
  const tile = `#level-grid .level-tile:nth-child(${level + 1})`;
  await page.waitForSelector(`${tile}:not(:disabled)`, { state: 'visible' });
  await page.click(tile);
  await page.waitForFunction(() => window.__clipGame?.cards.length && document.getElementById('next-menu').hidden && !document.getElementById('page').inert, null, { timeout: 30000 });
  await page.evaluate(([tile, PACE]) => {
    const $ = id => document.getElementById(id), game = window.__clipGame, n = game.cards.length;
    // a reading order that wanders the board, the same each run (a fixed stride through the cards); each card's twin is next
    const taps = [], stride = [7, 5, 11].find(s => n % s);
    for (let k = 0, i = 5 % n; k < n; k++, i = (i + stride) % n) if (!taps.includes(i)) taps.push(i, game.cards.findIndex((c, j) => j !== i && c.figure === game.cards[i].figure));
    let next = performance.now() + 300 * PACE, k = 0, replay = 0;
    const step = now => {
      if (k < taps.length && now >= next) {
        document.querySelectorAll('.card-btn')[taps[k]].click();
        next = now + (k++ % 2 ? 700 : 420) * PACE;
      } else if (k === taps.length) {
        if (replay === 0 && !$('done-menu').hidden && now >= next + 1100) { replay = 1; next = now + 450; }
        if (replay === 1 && now >= next && !$('done-menu').hidden) $('to-levels').click();
        if (replay === 1 && !$('levels-menu').hidden) { document.querySelector(tile).click(); replay = 2; }
      }
      if (replay < 2) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [tile, PACE]);
}
