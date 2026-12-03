// Every mini-game stands on Plassa, packages/plassa/src/ (docs/jocs/README.md, «Shared base»): its page links the base before its own
// CSS and gets the shared watchdog and boot art; its CSS never redefines a base selector; its main.js wires the base's keyboard,
// UI sound, page life and backdrop. The copies of mulassa.cat's modules stay in step until the main game moves onto Plassa.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = p => readFileSync(join(root, p), 'utf8');
const games = readdirSync(join(root, 'src/jocs/games'));
assert(games.length > 0, 'no games found');
const pageOf = id => (id === 'pop' ? 'pop/index.html' : `jocs/${id}/index.html`);

// the selectors a CSS file defines (comments, at-rule preludes, keyframe steps and font faces left out)
function selectors(css) {
  const out = new Set();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)) {
    const head = m[1].trim();
    if (!head || head.startsWith('@')) continue;
    for (const s of head.split(',').map(x => x.trim().replace(/\s+/g, ' '))) if (s && !/^(from|to|[\d.]+%)$/.test(s)) out.add(s);
  }
  return out;
}
// A pulsing play button can fill its column. Its animation must never enlarge it.
const baseCss = read('packages/plassa/src/base.css');
const invite = baseCss.match(/@keyframes\s+btn-invite\s*\{((?:[^{}]|\{[^{}]*\})*)\}/);
assert(invite, 'the shared play button has an invitation animation');
for (const [, value] of invite[1].matchAll(/\bscale:\s*([^;}]+)/g)) {
  assert(value.trim().split(/\s+/).every(v => Number(v) <= 1), `btn-invite enlarges the play button: scale ${value}`);
}
const gameCss = read('packages/plassa/src/game.css');
assert.match(read('packages/plassa/src/tap-start.js'), /id: 'tap-start',\s*className: '[^']*\bbtn-invite\b/);
function checkButtonMotion(css) {
  for (const [, selector, animation] of css.matchAll(/([^{}]+)\{[^{}]*?\banimation(?:-name)?:\s*([^;}]+)/g)) {
    if (!selector.split(',').some(s => /(?:#tap-start|\.btn(?:-[\w-]+)?|\.game-play|\bbutton)\s*$/.test(s))) continue;
    for (const [, name, frames] of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      if (!animation.split(/[\s,]+/).includes(name)) continue;
      for (const [, values] of frames.matchAll(/\bscale(?:\s*:\s*|[XY]?\()([^;})]+)/gi)) {
        assert(values.trim().split(/[\s,]+/).every(v => Number(v) <= 1), `${name} enlarges the button`);
      }
    }
  }
}
checkButtonMotion(baseCss + gameCss);
assert.throws(() => checkButtonMotion('#tap-start { animation: sp-breathe 2s infinite } @keyframes sp-breathe { 50% { scale: 1.04 } }'), /sp-breathe enlarges the button/);
const base = new Set([...selectors(baseCss), ...selectors(gameCss)]);
base.delete(':root'); // a game's tokens

for (const id of games) {
  const page = read(pageOf(id));
  const links = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  const at = href => links.indexOf(href);
  assert(at('/packages/plassa/src/base.css') === 0 && at('/packages/plassa/src/game.css') === 1, `${pageOf(id)}: links base.css then game.css first (got ${links.join(', ')})`);
  assert(page.includes('<script id="boot-watchdog" src="/packages/plassa/src/boot-watchdog.js"></script>'), `${pageOf(id)}: the shared boot watchdog`);
  assert(page.indexOf('id="boot-watchdog"') < page.indexOf('type="module"'), `${pageOf(id)}: the watchdog before the module`);
  assert(page.includes('<!-- mula-load -->'), `${pageOf(id)}: the boot art comes from mula-load.html`);

  for (const [, body] of page.matchAll(/<button\b[^>]*\bdata-t-aria="music"[^>]*>([\s\S]*?)<\/button>/g)) {
    assert.equal(body.trim(), '<!-- music-icon -->', `${pageOf(id)}: use the shared music icon`);
  }

  if (id === 'memory') assert.match(page, /id="home-free"[^>]*><!-- dice-icon -->/, 'Memory takes its dice from Plassa');

  const dir = `src/jocs/games/${id}`;
  for (const f of readdirSync(join(root, dir)).filter(f => f.endsWith('.css'))) {
    const again = [...selectors(read(`${dir}/${f}`))].filter(s => base.has(s));
    assert.deepEqual(again, [], `${dir}/${f} redefines base selectors: set a token or add the rule to the base`);
  }
  const main = read(`${dir}/main.js`);
  for (const name of ['setUiSound', 'soundOnPress', 'setupSheetKeys', 'onPageLeave', 'closeOnBackdrop', 'onEveryGesture'])
    assert(new RegExp(`\\b${name}\\(`).test(main), `${dir}/main.js: wire ${name} from packages/plassa/src/`);
  assert(main.includes("import '#plassa/focus.js'"), `${dir}/main.js: import '#plassa/focus.js' (keyboard vs pointer)`);
}

// Mulassa Games' selector (jocs/index.html) is a Plassa page too: the shell, the boot screen with the shared watchdog (a failed module
// left a black page on a real iPhone), the keyboard/pointer module and the UI sound; its CSS never redefines a base selector either
{
  const page = read('jocs/index.html'), links = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  assert(links[0] === '/packages/plassa/src/base.css' && links[1] === '/packages/plassa/src/game.css', 'jocs/index.html: links base.css then game.css first');
  assert(page.includes('<script id="boot-watchdog" src="/packages/plassa/src/boot-watchdog.js"></script>') && page.indexOf('id="boot-watchdog"') < page.indexOf('type="module"'), 'jocs/index.html: the watchdog before the module');
  assert(page.includes('id="boot"') && page.includes('id="boot-art"><!-- mula-load -->'), 'jocs/index.html: the boot screen with the running Mulassa');
  const main = read('src/jocs/menu/main.js');
  assert(/from '#plassa\/focus\.js'/.test(main) && /\bsetUiSound\(/.test(main) && /\bsoundOnPress\(/.test(main), 'src/jocs/menu/main.js: keyboard vs pointer and UI sound from the base');
  assert.deepEqual([...selectors(read('src/jocs/menu/style.css'))].filter(sel => base.has(sel)), [], 'src/jocs/menu/style.css redefines base selectors');
}

// the boot art is the main game's (src/ui/loader.js) until mulassa.cat uses Plassa's
const art = read('src/ui/loader.js').match(/export const MULASSA_SVG = '([^']+)'/)[1];
assert.equal(read('packages/plassa/src/mula-load.html').trim(), art, 'mula-load.html drifted from src/ui/loader.js MULASSA_SVG');
// two backdrops by design (native dialogs here, the games' covers in Plassa), one arming time for an unasked sheet
const armMs = p => read(p).match(/const ARM_MS = (\d+);/)[1];
assert.equal(armMs('src/ui/backdrop.js'), armMs('packages/plassa/src/backdrop.js'), 'an unasked sheet arms after the same time everywhere');
// Shared source ownership is enforced by tests/build/modules.mjs's thin re-export list.
console.log(`shared base: ${games.length} game(s) on Plassa, no base selector redefined, shared owners ok`);
