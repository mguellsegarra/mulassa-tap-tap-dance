// Valls's sky clock: where in daycycle.js's loop a run starts (the real sky of that civil minute, Europe/Madrid) and what minute of
// the day the loop is showing as the metres go by. The loop is distance-driven as ever; this only dates its keys for one day:
// each key carries the sun's real altitude (daycycle.js), so a run starting at 18:40 in July opens on the golden hour and one at
// 14:00 in December on a low winter sun. The evening is told LANE_DUSK_SHIFT minutes early (darkness comes before the real one);
// the dawn is real. Nothing here touches the rules or the score.
import { LANE_KEYS, LANE_LOOP, LANE_SUNSET_FROM, lookAtPhase } from './daycycle.js';

const RAD = Math.PI / 180, DAY = 1440, MINUTE = 60000;
const VALLS_LAT = 41.2865, VALLS_LON = 1.2497; // Valls (Alt Camp), degrees north and east
export const LANE_DUSK_SHIFT = 30; // minutes

// Europe/Madrid by the EU rule (Directive 2000/84/EC): CEST (UTC+2) from the last Sunday of March 01:00 UTC to the last Sunday of October 01:00 UTC
const lastSunday = (y, m) => Date.UTC(y, m, 31 - new Date(Date.UTC(y, m, 31)).getUTCDay(), 1);
export const madridOffset = ms => { const y = new Date(ms).getUTCFullYear(); return ms >= lastSunday(y, 2) && ms < lastSunday(y, 9) ? 120 : 60; };
const mod = (a, n) => ((a % n) + n) % n;

// The sun's declination (rad) and the equation of time (minutes) at an instant: the Astronomical Almanac's low-precision formulae
// (good to ~0.01° and well under a minute of time from 1950 to 2050).
function sunAt(ms) {
  const n = ms / 86400000 + 2440587.5 - 2451545;
  const L = mod(280.460 + .9856474 * n, 360), g = (357.528 + .9856003 * n) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + .020 * Math.sin(2 * g)) * RAD, eps = (23.439 - 4e-7 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / RAD;
  return { dec: Math.asin(Math.sin(eps) * Math.sin(lambda)), eot: 4 * (mod(L - ra + 180, 360) - 180) };
}

// The loop's keys dated for the local day of `ms`: [[metres, minutes since the loop's start]], the start being the instant `anchor`
// (the first evening key). `sunAlt` keys before the night's middle are evening (after noon), the later ones morning (the last, at
// LANE_LOOP, is the next evening: one day on).
export function landmarks(ms) {
  const local = new Date(ms + madridOffset(ms) * MINUTE), day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const { dec, eot } = sunAt(day + 12 * 60 * MINUTE);
  const noon = day + (720 - 4 * VALLS_LON - eot) * MINUTE; // the sun's transit, UTC
  const sinLat = Math.sin(VALLS_LAT * RAD) * Math.sin(dec), cosLat = Math.cos(VALLS_LAT * RAD) * Math.cos(dec);
  // minutes from the sun's transit to its altitude `alt`: from 25° at the winter noon to below -12° at midnight, so every key exists all year
  const span = alt => 4 * Math.acos(Math.min(1, Math.max(-1, (Math.sin(alt * RAD) - sinLat) / cosLat))) / RAD;
  const t = LANE_KEYS.filter(k => k[4] != null).map(([u, , , , alt]) => [u, u < LANE_LOOP / 2 || u === LANE_LOOP ? span(alt) - LANE_DUSK_SHIFT + (u === LANE_LOOP ? DAY : 0) : DAY - span(alt)]);
  const noonAltitude = 90 - VALLS_LAT + dec / RAD;
  return { rows: t.map(([u, m]) => [u, m - t[0][1]]), anchor: noon + t[0][1] * MINUTE, noonAltitude };
}

// piecewise-linear and monotonic both ways: metres → minutes (x = 0) or minutes → metres (x = 1)
function through(rows, v, x) {
  let i = 0;
  while (i < rows.length - 2 && v >= rows[i + 1][x]) i++;
  const [a, b] = [rows[i], rows[i + 1]], f = (v - a[x]) / (b[x] - a[x]);
  return a[1 - x] + (b[1 - x] - a[1 - x]) * f;
}

// → { sample, reset }. `previewMetres` null/undefined = the real clock; a number (0 included) = the dev preview ?m0=: the loop
// opens at that many metres of the landmarks (0 = day, 600 = sunset, 700 = blue hour, 1000 = night) and the dial shows that moment of `date`'s day.
export function createLaneTime(date = new Date(), previewMetres = null) {
  const preview = Number.isFinite(previewMetres) ? Math.max(0, previewMetres) : null;
  let rows, anchor, noonAltitude, start, base; // the day's keys; the first key's instant; the loop metres a run starts at; the instant of the loop's metre 0

  // The civil offset only changes twice a year. No Date construction in the ordinary frame loop.
  let yearStart = Infinity, nextYear = -Infinity, summer, winter;
  function civilOffset(at) {
    if (at < yearStart || at >= nextYear) {
      const year = new Date(at).getUTCFullYear();
      yearStart = Date.UTC(year, 0, 1);
      nextYear = Date.UTC(year + 1, 0, 1);
      summer = lastSunday(year, 2);
      winter = lastSunday(year, 9);
    }
    return at >= summer && at < winter ? 120 : 60;
  }

  // Call at every run's start (and once at the boot): the start is the clock of that moment, so each run opens on the sky of its minute.
  function reset(now = new Date()) {
    ({ rows, anchor, noonAltitude } = landmarks(now.getTime()));
    if (preview === null) {
      const x = mod((now.getTime() - anchor) / MINUTE, DAY);
      start = through(rows, x, 1); base = now.getTime() - x * MINUTE;
    } else { start = mod(preview - LANE_SUNSET_FROM, LANE_LOOP); base = anchor; }
  }
  reset(date);

  // → civil minutes since Madrid's midnight (a float, 0 ≤ m < 1440, jumps with the DST change) of the loop at `metres` of the run;
  // `palette` (laneLookBuffer()) gets that sky. absolute: `metres` are absolute cycle metres (warm-up shots: 675 = dusk), not the run's.
  function sample(metres, palette, absolute = false) {
    const u = absolute ? metres - LANE_SUNSET_FROM : start + metres, lap = Math.floor(u / LANE_LOOP), inLap = u - lap * LANE_LOOP;
    lookAtPhase(inLap, palette, noonAltitude);
    const at = (absolute ? anchor : base) + (lap * DAY + through(rows, inLap, 0)) * MINUTE;
    return mod((at + civilOffset(at) * MINUTE) / MINUTE, DAY);
  }
  return { sample, reset };
}
