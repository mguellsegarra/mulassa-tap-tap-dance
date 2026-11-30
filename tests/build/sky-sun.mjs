// The app home's sky follows the sun over Valls (Sky.swift and Sky.kt each compute it): both must use the same formula,
// place, events and keys, or the sky turns at different times on each platform. And the formula must be right: today's
// events in Valls, computed here from the iOS numbers, must land on the published times (a few minutes off at most).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = f => readFileSync(join(root, f), 'utf8');
const body = (src, from, what) => { const a = src.indexOf(from); assert(a >= 0, `${what} not found`); return src.slice(a, src.indexOf('\n    }\n', a) + 1 || undefined); };
const swift = read('ios/App/App/Launcher/Sky.swift'), kt = read('android/app/src/main/java/cat/mulassa/games/launcher/Sky.kt');
const ios = body(swift, 'static func vallsSun', 'iOS vallsSun');
const android = kt.slice(kt.indexOf('fun vallsSun'), kt.indexOf('\n}\n', kt.indexOf('fun vallsSun')));
assert(android.length > 100, 'Android vallsSun not found');

// every number of the formula from the equation of time on, in order (Kotlin's 6.0 is Swift's 6; its offset is in ms)
const nums = src => [...src.slice(src.search(/(let|val) eq/)).matchAll(/(?<![\w.])-?\d+(?:\.\d+)?/g)].map(m => +m[0] === 3600000 ? 3600 : +m[0]);
assert.deepEqual(nums(android), nums(ios), 'the sun over Valls is computed differently on iOS and Android');
// both feed the clock that maps the day's eight events onto the sky's eight inner keys
assert.match(swift, /Sky\(hour: clock\(h, sun: vallsSun\(date\)\)\)/);
assert.match(kt, /skyAt\(clock\(hour \?: now\(\), vallsSun\(\)\)\)/);
const keys = [...swift.slice(swift.indexOf('keys:'), swift.indexOf('let top, middle')).matchAll(/\((\d+(?:\.\d+)?), "#/g)].map(m => +m[1]);
assert.equal(keys.length - 2, 8, 'the sky needs one inner key per sun event');

// the formula itself, transcribed from the iOS code: 29 Nov 2026 in Valls (CET) and 21 Jun 2026 (CEST)
function sun(day, zone) {
  const g = 2 * Math.PI / 365 * (day - 1), { cos, sin, acos, PI } = Math;
  const eq = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g));
  const dec = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g) - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g) - 0.002697 * cos(3 * g) + 0.00148 * sin(3 * g);
  const lat = 41.2864 * PI / 180, noon = (720 - 4 * 1.2497 - eq) / 60 + zone;
  const half = alt => acos((sin(alt * PI / 180) - sin(lat) * sin(dec)) / (cos(lat) * cos(dec))) * 12 / PI;
  return { rise: noon - half(-0.833), set: noon + half(-0.833) };
}
const constants = src => nums(src).filter(v => v % 1).slice(0, 16);   // the fractional constants, up to sunrise's -0.833
assert.deepEqual(constants('let eq' + sun.toString().split('const eq')[1]), constants(ios), 'the iOS formula changed: update the transcription here');
const near = (h, hm, what) => assert(Math.abs(h - (hm[0] + hm[1] / 60)) < 4 / 60, `${what}: ${h.toFixed(3)} h`);
const nov = sun(333, 1), jun = sun(172, 2);
near(nov.rise, [7, 59], 'sunrise 29 Nov'); near(nov.set, [17, 28], 'sunset 29 Nov');
near(jun.rise, [6, 22], 'sunrise 21 Jun'); near(jun.set, [21, 31], 'sunset 21 Jun');
console.log('sky-sun ok');
