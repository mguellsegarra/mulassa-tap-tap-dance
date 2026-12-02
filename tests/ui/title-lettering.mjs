// One MULASSA logo across the family: the selector, Mulassa Games, Pop, the canvas splash and the apps' launcher draw the
// same generated shapes (tools/brand/logo.py: red letters in a cream ring, a black line and volume), so no page keeps an
// old lettering or a stale copy of the paths.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LOGO, LOGO_COLOURS } from '../../src/brand/logo.js';

const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const LAYERS = [[LOGO_COLOURS.dark, LOGO.dark], [LOGO_COLOURS.cream, LOGO.cream], [LOGO_COLOURS.red, LOGO.red]];
const group = LAYERS.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('');

for (const [page, n, glints] of [['index.html', 2, 0], ['jocs/index.html', 1, 1], ['pop/index.html', 1, 1], ['jocs/lane/index.html', 1, 1], ['jocs/memory/index.html', 1, 1]]) {
  if (page.startsWith('jocs/') && page !== 'jocs/index.html' && !existsSync(new URL(`../../${page}`, import.meta.url))) continue; // a game's page not in this checkout yet
  const html = read(page);
  const logos = [...html.matchAll(/<g class="ml-logo">(.*?)<\/g>/gs)].map(m => m[1]);
  assert.equal(logos.length, n, `${page}: ${n} logo(s)`);
  for (const g of logos) assert.equal(g, group, `${page}: the logo is tools/brand/logo.py's current shapes`);
  const glint = [...html.matchAll(/<path class="ml-lletres" fill="#fff" d="([^"]*)"\/>/g)].map(m => m[1]);
  assert.equal(glint.length, glints, `${page}: ${glints} glint copy`);
  for (const d of glint) assert.equal(d, LOGO.red, `${page}: the glint sweeps the logo's own letters`);
  assert(!/<text[^>]*>MULASSA<\/text>/.test(html), `${page}: no MULASSA lettering left as text`);
  // a game's title as Pop's: its word under the glinting MULASSA, one popping letter per <i> (Plassa's .logo-word)
  const name = html.match(/<h1 class="[a-z]+-title" aria-label="Mulassa ([A-Za-z]+)"/)?.[1];
  if (glints && name) {
    const letters = [...name.toUpperCase()].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('');
    assert(html.includes(`<span class="logo-word" aria-hidden="true">${letters}</span></h1>`), `${page}: ${name}'s letters pop under the logo`);
  }
}

const title = read('src/hud/title.js');
assert(/from '\.\.\/brand\/logo\.js'/.test(title) && /new Path2D\(LOGO\[k\]\)/.test(title), 'the canvas splash paints the generated paths');
assert(!/fillText\('MULASSA'/.test(title), 'the canvas splash draws no MULASSA text');

// the apps' launchers: only in a checkout that has the apps (release/2.0.0 on)
const app = p => existsSync(new URL(`../../${p}`, import.meta.url)) ? read(p) : null;
const ios = app('ios/App/App/Assets.xcassets/mulassa_logo.imageset/mulassa_logo.svg');
if (ios) for (const [, d] of LAYERS) assert(ios.includes(d), 'the iOS launcher logo is the current one');
const android = app('android/app/src/main/res/drawable/mulassa_logo.xml');
if (android) for (const [, d] of LAYERS) assert(android.includes(d), 'the Android launcher logo is the current one');

console.log('MULASSA logo ok');
