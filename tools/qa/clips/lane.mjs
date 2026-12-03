// Mulassa Lane's clips for the games selector (tools/qa/record-clip.mjs): the dev bot running the road to Valls (?autoplay,
// the dev server), nothing but the road. Run `npm run dev` first; PORT if it is not 5178.
export const url = `http://localhost:${process.env.PORT ?? 5178}/jocs/lane/?autoplay&mute`;
export const seconds = 10;
// the run's own page: no distance, no crash flash, no 3, 2, 1
export const css = '#hud, #count, #flash, #rotate { display: none !important; }';
export const crf = 29; // as Pop's
export const clips = [
  // a big screen's hero, 8:3: the road stands at the right of the title. A page 46% wider, its left 1920 px kept: the road at
  // 73% of the clip and fields to its left edge (a 23vw shift, as Pop's, left a flat dark strip with a hard edge in the selector)
  { name: 'lane', viewport: [2804, 720], crop: [0, 0, 1920, 720] },
  { name: 'lane-tall', viewport: [768, 720] },   // a phone's backdrop
];
export async function prepare(page) {
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
  for (const id of ['tap-start', 'play']) { await page.waitForSelector(`#${id}`, { state: 'visible' }); await page.click(`#${id}`, { force: true }); } // (force: they pulse)
  await page.waitForSelector('#hud', { state: 'visible' });
  await page.waitForTimeout(6000); // the road fills up and she has picked up speed
}
