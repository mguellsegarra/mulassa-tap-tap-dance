// The app home's town (Valls at the foot of the sky) is drawn twice: SwiftUI (Sky.swift) and Compose (Sky.kt). Both must
// show the same two images at the same size, presence and hourly light, or the home looks different on one platform
// only; and both images must exist where each app loads them.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = f => readFileSync(join(root, f), 'utf8');
const block = (src, from, what) => { const a = src.indexOf(from); assert(a >= 0, `${what} not found`); return src.slice(a, src.indexOf('\n}\n', a)); };
const ios = block(read('ios/App/App/Launcher/Sky.swift'), 'private struct Town', 'iOS Town');
const kt = read('android/app/src/main/java/cat/mulassa/games/launcher/Sky.kt');
const android = block(kt, 'fun BoxScope.Town', 'Android Town') + block(kt, 'private fun townLight', 'Android townLight');

for (const f of ['ios/App/App/Assets.xcassets/valls.imageset/valls.png', 'ios/App/App/Assets.xcassets/valls-nit.imageset/valls-nit.png',
  'android/app/src/main/res/drawable-nodpi/valls.png', 'android/app/src/main/res/drawable-nodpi/valls_nit.png']) {
  assert(existsSync(join(root, f)), `${f} is missing: run tools/app/valls-skyline.py`);
}
assert.match(ios, /Image\("valls"\)/); assert.match(ios, /Image\("valls-nit"\)/);
assert.match(android, /R\.drawable\.valls\b/); assert.match(android, /R\.drawable\.valls_nit\b/);

const num = (src, re, what) => { const m = src.match(re); assert(m, `${what} not found`); return +m[1]; };
for (const [what, swift, kotlin] of [
  ['width in screens', /width \* ([\d.]+),/, /screenWidthDp\.dp \* ([\d.]+)f/],
  ["day's presence", /opacity\(([\d.]+) \* \(1 - sky\.stars\)\)/, /alpha = ([\d.]+)f \* \(1f - sky\.stars\)/],
  ["night's presence", /opacity\(([\d.]+) \* sky\.stars\)/, /alpha = ([\d.]+)f \* sky\.stars\)/],
  ['how far it sinks', /static let sink: CGFloat = ([\d.]+)/, /\+ ([\d.]+)\.dp\.toPx\(\)/],
]) assert.equal(num(ios, swift, `iOS ${what}`), num(android, kotlin, `Android ${what}`), `the town's ${what} differs between iOS and Android`);

// the hour's light: the same colours and the same hours, in the same order
const light = src => [...src.slice(src.search(/var light|fun townLight/)).matchAll(/#[0-9a-f]{6}|h (?:<|-) [\d.]+|\/ [\d.]+/g)].map(m => m[0]);
assert.deepEqual(light(android.replace(/(\d)f\b/g, '$1')), light(ios), "the town's light by the hour differs between iOS and Android");
console.log('valls-town ok');
