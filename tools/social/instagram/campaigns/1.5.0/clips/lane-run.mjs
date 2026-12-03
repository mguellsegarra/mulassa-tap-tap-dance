// The game's autoplay drives a full run through the current Lane scenery.
const env = process.env;
export const url = `http://localhost:${env.PORT ?? 5178}/jocs/lane/?autoplay&mute&m0=${env.LANE_M0 ?? 1000}`;
export const seconds = Number(env.LANE_SECONDS ?? 50);
export const css = '#hud, #count, #flash, #rotate { display: none !important; }';
export const crf = 16;
export const clips = [{ name: env.LANE_NAME ?? 'lane-current', viewport: [1080, 1920] }];
export async function prepare(page) {
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 120000 });
  for (const id of ['tap-start', 'play']) {
    await page.waitForSelector(`#${id}`, { state: 'visible' });
    await page.click(`#${id}`, { force: true });
  }
  await page.waitForSelector('#hud', { state: 'visible' });
  await page.waitForTimeout(1200);
}
