// Mulassa Memory's clips for the games selector (tools/qa/record-clip.mjs): the Bestiari level (16 cards) played by a bot
// that lives only here (Memory has no ?autoplay). It knows the board, as someone who has seen it: the recorder's copy of
// game.js hands it the deck (route below, the dev server's file untouched), so every turn is a pair. Its taps run on the
// recorder's held clock. The loop: it starts on the dealt board, face down; after the last pair it deals the level again,
// so the clip ends on the same face-down board and the dissolve shows no pair turning back. Run `npm run dev` first; PORT
// if it is not 5178.
export const url = `http://localhost:${process.env.PORT ?? 5178}/jocs/memory/?mute`;
export const seconds = 13; // the 8 pairs and a new deal
export const css = '#hud, .cover { visibility: hidden !important; } #rotate { display: none !important; }'; // the cards and the felt only (the sheets of the replay too)
export const crf = 29; // as Pop's
export const clips = [
  // a big screen's hero, 8:3: the board stands at the right (prepare), the left fades out under the game's name
  { name: 'memory', viewport: [1920, 720] },
  { name: 'memory-tall', viewport: [768, 720] },   // a phone's backdrop
];
export async function prepare(page) {
  // the deck for the bot: game.js as served, with createGame's game kept on window (only in this browser)
  await page.route(/\/src\/jocs\/games\/memory\/game\.js/, async route => {
    const res = await route.fetch(), body = await res.text();
    if (!body.includes('  return game;\n}')) throw new Error('memory clip: createGame changed, update the recipe');
    await route.fulfill({ response: res, body: body.replace('  return game;\n}', '  return (window.__clipGame = game);\n}') });
  });
  await page.evaluate(() => localStorage.setItem('memory-levels-done', '1')); // the Bestiari open
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
  // the board's room is #area, and the camera centres the cards in it. The selector crops the clip to fill its hero: the wide
  // one keeps the cards right of the title and clear of the speaker, the tall one inside the phone's middle 58%
  const wide = page.viewportSize().width > 1200;
  await page.addStyleTag({ content: `#page { padding: ${wide ? '15vh 10vw 12vh 50vw' : '12vh 21vw'} !important; }` });
  for (const id of ['tap-start', 'home-levels']) { await page.waitForSelector(`#${id}`, { state: 'visible' }); await page.click(`#${id}`, { force: true }); }
  await page.waitForSelector('#level-grid .level-tile:nth-child(2):not(:disabled)', { state: 'visible' });
  await page.click('#level-grid .level-tile:nth-child(2)');
  await page.waitForFunction(() => window.__clipGame?.cards.length === 16 && document.getElementById('next-menu').hidden && !document.getElementById('page').inert, null, { timeout: 30000 });
  await page.evaluate(() => {
    const $ = id => document.getElementById(id), game = window.__clipGame;
    // a reading order that wanders the board, the same each run; each card's twin is the next tap
    const order = [5, 10, 0, 15, 3, 12, 6, 9, 1, 14, 7, 8, 2, 13, 4, 11], taps = [];
    for (const i of order) if (!taps.includes(i)) taps.push(i, game.cards.findIndex((c, j) => j !== i && c.figure === game.cards[i].figure));
    let next = performance.now() + 1000, k = 0, replay = 0; // a still board first: the clip's poster and its loop point
    const step = now => {
      if (k < taps.length && now >= next) {
        document.querySelectorAll('.card-btn')[taps[k]].click();
        next = now + (k++ % 2 ? 700 : 420); // a look at the first face, then the pair's pop before the next
      } else if (k === taps.length) {
        // the level's end sheet (hidden; it takes taps after 400 ms, plassa/backdrop.js), then the same level again: the cards
        // drop in face down, as at the start
        if (replay === 0 && !$('done-menu').hidden && now >= next + 1100) { replay = 1; next = now + 450; } // the finale's shower on the full board first
        if (replay === 1 && now >= next && !$('done-menu').hidden) $('to-levels').click();
        if (replay === 1 && !$('levels-menu').hidden) { document.querySelector('#level-grid .level-tile:nth-child(2)').click(); replay = 2; }
      }
      if (replay < 2) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
