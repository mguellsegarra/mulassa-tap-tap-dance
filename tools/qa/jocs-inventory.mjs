// Dev-server visual inventory. Use a fresh scratch directory per run. See --plan for the capture matrix.
// JOCS_URL=http://127.0.0.1:5189 PW_PROJECT=/trusted/project CHROME_MIN=158.0.8127.107 node tools/qa/jocs-inventory.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CAT_WORDS, codeOf } from './ui-inventory.mjs';
import { lock } from './capture-lib.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const viewport = [[320,568],[375,667],[393,852],[430,932],[1024,768],[1280,800],[1440,700],[1920,1080],[667,375]];
const paths = { menu: '/jocs/', memory: '/jocs/memory/', lane: '/jocs/lane/', pop: '/pop/' };
const scenes = [];
function scene(game, id, name, target, actions = [], options = {}) {
  scenes.push({ game, code: 'G' + game + '-S' + String(id).padStart(2,'0'), name, target, actions, ...options });
}
const phone = v => v < 4;
const results = [];
const exclusions = [
  'Update available: packages/plassa/src/update-watch.js reloads the quiet page automatically. There is no update sheet.',
  'Memory: the home has a sound toggle and install help. The page mounts no ranking, account, settings, or help sheet. Leave during a partly played deal opens quit-menu.',
  'Menu: boots straight into the carousel. The tap gate belongs to the individual games.',
  'Lane: this checkout has no separate discoveries gallery or night mode. Alcaldessa is a runner and can appear as the named culprit.',
  'The stock ranking mock clamps its size to at least one player. Empty-board shots use an explicitly empty local mock response. Pagination retries use falla-pagina.',
  'CAPTCHA and native installation prompts depend on external providers or browser installation eligibility. This run uses isolated profiles and the local mock service.',
  'Native language picker popup: browser chrome. The selected language and the settings row are captured in the page.',
];
for (const game of Object.keys(paths)) {
  const menu = game === 'menu';
  scene(game, 1, 'Loading', '#boot:not(.fail)', [], { phase:'loading' });
  if (!menu) scene(game, 2, 'Tap to start', '#tap-start', [], { phase:'start' });
  scene(game, 3, 'Home', menu ? '#games-menu' : game === 'memory' ? '#home' : '#menu');
  const music = menu ? '#games-music' : game === 'memory' ? '#home-music' : '#menu-music';
  scene(game, 4, 'Sound toggled', music, [music]);
  const install = menu ? '#games-install' : '#menu-install';
  scene(game, 5, 'Install instructions (iOS UA)', '#install-steps-menu:modal', [install], { ua:'ios', vp:phone });
  scene(game, 6, 'Install instructions (in-app UA)', '#install-steps-menu:modal', [install], { ua:'inapp', vp:phone });
  scene(game, 7, 'Module load failure', '#boot.fail', [], { phase:'fail' });
  if (!menu) scene(game, 8, 'WebGL unavailable', '#boot.fail', [], { phase:'gpu' });
}
scene('menu', 9, 'Rotate phone', 'body.wrong-orient #rotate', [], { phase:'rotate', vp:v => v === 8 });
for (const [i, game] of ['lane','memory','tap','pop','aviat-2'].entries()) {
  scene('menu', 10+i, 'Selected '+game, '#games-hero[data-game="'+game+'"]', Array.from({length:i}, (_,n) => async p => {
    await p.keyboard.press('ArrowRight');
    await p.locator('#games-hero[data-game="'+['memory','tap','pop','aviat-2'][n]+'"]').waitFor();
  }));
}
scene('memory', 10, 'Level picker', '#levels-menu', ['#home-levels']);
scene('memory', 11, 'Free mode picker', '#free-pick-menu', ['#home-free']);
const start = ['#play'];
const dealt = async p => p.locator('#page:not([inert]) .card-btn').first().waitFor();
const deal = [...start, dealt];
async function pairs(p) {
  const ids = await p.evaluate(() => window.__memory.game.cards.map(c => c.figure.id));
  const groups = new Map();
  ids.forEach((id, i) => { if (!groups.has(id)) groups.set(id, []); groups.get(id).push(i); });
  return [...groups.values()];
}
const turn = (p,i) => p.locator('.card-btn').nth(i).click();
const miss = async p => { const [a,b] = await pairs(p); await turn(p,a[0]); await turn(p,b[0]); };
const match = async p => { for (const i of (await pairs(p))[0]) await turn(p,i); };
const win = async p => { for (const pair of await pairs(p)) for (const i of pair) await turn(p,i); };
scene('memory', 12, 'Level start', '#next-menu', start);
scene('memory', 13, 'Deal', '.card-btn', deal);
scene('memory', 14, 'One card up', '.card-btn[aria-disabled=true]', [...deal, p => turn(p,0)]);
scene('memory', 15, 'Miss', '.card-btn[aria-disabled=true]', [...deal, miss]);
scene('memory', 16, 'Matched pair', '.card-btn[aria-disabled=true]', [...deal, match]);
scene('memory', 17, 'Leave partly played level', '#quit-menu', [...deal, match, '#hud-back']);
scene('memory', 18, 'Level complete', '#done-menu', [...deal, win]);
scene('memory', 19, 'Free mode complete', '#free-menu', ['#home-free','.pick-num',dealt,win]);
scene('memory', 20, 'All levels complete', '#done-menu', [...deal,win], { progress:7 });
scene('memory', 21, 'Saved progress', '#level-grid', ['#home-levels'], { progress:3 });

for (const game of ['lane','pop']) {
  scene(game, 30, 'Settings', '#settings-menu:modal', ['#settings']);
  scene(game, 31, 'Privacy', '#privacy-menu:modal', ['#settings','#settings-privacy']);
  scene(game, 32, 'Account', '#account-menu:modal', ['#settings','#settings-profile']);
  scene(game, 33, 'Mailbox sign-in prompt', '#gate-menu:modal', ['#settings','#settings-feedback']);
  scene(game, 34, 'Verified mailbox', '#feedback-menu:modal', ['#settings','#settings-feedback'], { query:'account=verified' });
  scene(game, 35, 'Board loading', '#board-note', ['#menu-best']);
  scene(game, 36, 'Mock board', '#board-list .player-name', ['#menu-best']);
  scene(game, 37, 'Player card', '#card-stats', ['#menu-best','#board-list .player-name',async p => p.locator('#card-stats > *').first().waitFor()]);
  scene(game, 38, 'Pagination retry', '#board-list .more button', ['#menu-best', async p => {
    await p.locator('#board-list .player-name').first().waitFor();
    await p.locator('#board-list .more').scrollIntoViewIfNeeded();
  }], { query:'jugadors=140&falla-pagina' });
  scene(game, 39, 'Account name or sign-in', '#profile-menu:modal', ['#settings','#settings-profile','#profile-main']);
  scene(game, 40, 'Crash result', '#end-menu', game === 'pop' ? ['#play','#level-go'] : start);
  scene(game, 41, 'Publish prompt', '#profile-menu[data-unasked]:modal', game === 'pop' ? ['#play','#level-go'] : start, { query:game === 'pop' ? 'sense-nom&autoplay=publica' : 'sense-nom' });
  scene(game, 42, 'Board request error', '#board-note', ['#menu-best',async p => p.waitForFunction(word => document.querySelector('#board-note').textContent === word, JSON.parse(readFileSync(join(root,'src/jocs/games',game,'locales',new URL(p.url()).searchParams.get('lang')+'.json')))['rank.error'])], { boardError:true });
}
scene('lane',10,'Credits','#credits-menu',['#credits-open'],{vp:phone});
scene('lane',11,'Running','#hud',[...start,async p => p.waitForFunction(() => window.__lane.mode === 'run' && window.__lane.run.distance > 0)],{query:'autoplay'});
scene('lane',12,'Paused','#pause-menu',[...start,'#pause']);
scene('lane',13,'Crash animation','#game',[...start,async p => p.waitForFunction(() => window.__lane.mode === 'crashed')]);
scene('lane',14,'Alcaldessa','#end-menu.shot',[...start,async p => p.waitForFunction(() => document.querySelector('#end-title')?.textContent.includes('Alcaldessa'))],{query:'alcaldessa'});
scene('pop',10,'Help','#help-menu',['#help']);
for (let i=0;i<3;i++) scene('pop',11+i,'Difficulty '+(i+1),'#level-menu',['#play','[data-level="'+i+'"]']);
scene('pop',14,'Countdown','#count',['#play','#level-go']);
scene('pop',15,'Running','#hud',['#play','#level-go',async p => p.waitForFunction(() => window.__pop.mode === 'play')],{query:'autoplay'});
scene('pop',16,'Paused','#pause-menu',['#play','#level-go','#pause']);
for (const game of ['lane','pop']) {
  scene(game,45,'Empty board (local fixture)','#board-note',['#menu-best', async p => {
    const lang = new URL(p.url()).searchParams.get('lang');
    const words = JSON.parse(readFileSync(join(root,'src/jocs/games',game,'locales',lang+'.json')));
    await p.waitForFunction(word => document.querySelector('#board-note').textContent === word,words['rank.empty']);
  }],{emptyBoard:true});
  scene(game,43,'Edit badge','#badge-menu:modal',['#settings','#settings-profile','.badge-edit'],{query:'account=verified'});
  scene(game,44,'In-app browser tip','#inapp-hint-menu:modal',[],{ua:'inapp',vp:phone});
}
function audit({ lang, catWords }) {
  const issues = [];
  const visible = el => el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && !el.closest('[inert],.sr-only');
  const top = [...document.querySelectorAll('dialog:modal')].at(-1)
    || [...document.querySelectorAll('#rotate,.cover')].filter(el => visible(el) && el.getBoundingClientRect().width > 0).at(-1)
    || document.body;
  const elements = [top,...top.querySelectorAll('*')].filter(visible);
  const css = el => el.id ? '#'+el.id : el.parentElement?.id ? '#'+el.parentElement.id+' > '+el.tagName.toLowerCase() : el.tagName.toLowerCase()+[...el.classList].map(c => '.'+CSS.escape(c)).join('');
  const add = (kind,el,detail) => issues.push({kind,selector:css(el),detail});
  const probe = document.createElement('i');
  probe.style.cssText = 'position:fixed;pointer-events:none;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.append(probe);
  const pad = getComputedStyle(probe);
  const safe = ['paddingTop','paddingRight','paddingBottom','paddingLeft'].map(k => parseFloat(pad[k]));
  probe.remove();
  for (const el of elements) {
    if (el instanceof HTMLImageElement && (!el.complete || !el.naturalWidth)) add('empty image',el,el.getAttribute('src'));
    if (!(el instanceof HTMLElement) || el.closest('svg,script,style,template')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const text = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    for (const n of text) {
      const words = n.textContent.toLowerCase().match(/\p{L}+/gu) || [];
      if (lang !== 'ca' && words.some(w => catWords.includes(w))) add('Catalan candidate',el,n.textContent.trim());
      const range = document.createRange(); range.selectNodeContents(n);
      const ink = range.getBoundingClientRect();
      for (let a = el; a; a = a.parentElement) {
        const c = getComputedStyle(a), box = a.getBoundingClientRect();
        if ((/hidden|clip/.test(c.overflowX) && (ink.left < box.left-2 || ink.right > box.right+2)) ||
            (/hidden|clip/.test(c.overflowY) && (ink.top < box.top-4 || ink.bottom > box.bottom+4))) {
          add('clipped text candidate',el,n.textContent.trim()); break;
        }
      }
    }
    if (!el.matches('button,a[href],select,input,textarea,[role=button]') || el.disabled) continue;
    let scrollable = false;
    for (let a = el.parentElement; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (/auto|scroll/.test(cs.overflowX+' '+cs.overflowY)) { scrollable = true; break; }
    }
    if (!scrollable && (r.left < safe[3] || r.right > innerWidth-safe[1] || r.top < safe[0] || r.bottom > innerHeight-safe[2])) add('outside safe viewport',el,r.toJSON());
    if (r.width < 44 || r.height < 44) add('small control candidate',el,[r.width,r.height]);
    const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if (hit && !el.contains(hit) && !hit.contains(el) && hit.closest('button,a,select,input,[role=button]')) add('control occluded',el,css(hit));
  }
  return {safe,issues};
}
const escape = s => String(s).replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function revision() {
  const git = (...args) => execFileSync('git',['--no-optional-locks',...args],{cwd:root,encoding:'utf8'}).trimEnd();
  return {time:new Date().toISOString(),head:git('rev-parse','HEAD'),dirty:git('status','--porcelain=v1','--untracked-files=all')};
}
const allUnits = scenes.flatMap(s => viewport.flatMap(([width,height],i) => {
  if (s.vp ? !s.vp(i) : i === 8) return [];
  return (i===0 || i===2 ? ['ca','de','ja'] : ['ca']).map(lang => ({s,width,height,i,lang,code:codeOf(s,'V'+(i+1),lang)}));
}));
const filter = process.argv.find(arg => arg.startsWith('--shot='))?.slice(7);
const units = allUnits.filter(u => !filter || u.code.startsWith(filter));
if (!units.length) throw Error('No matching shot codes');
if (new Set(units.map(u => u.code)).size !== units.length) throw Error('Duplicate capture code');
const out = mkdtempSync(join(tmpdir(),'mulassa-jocs-inventory-'));
mkdirSync(join(out,'shots'));
const snapshots = [];
let blocker = '';
function report() {
  const byCode = new Map(results.map(r => [r.code,r]));
  const html = ['<!doctype html><meta charset="utf-8"><title>Mini-game inventory</title><style>body{font:16px system-ui;margin:2rem;color:#222}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:1rem}figure{margin:0;break-inside:avoid}img{width:100%;height:230px;object-fit:contain;background:#eee}small{display:block;color:#666}h3{break-after:avoid}@media print{section{grid-template-columns:repeat(4,1fr)}img{height:120px}}</style><h1>Mini-game inventory</h1>',
    '<p>'+results.filter(r => r.file).length+' / '+units.length+' screenshots. '+escape(blocker)+'</p>',
    '<p><a href="manifest.json">Run manifest, audit observations and revision history</a></p>',
    ...exclusions.map(x => '<p>'+escape(x)+'</p>')];
  for (const game of Object.keys(paths)) {
    html.push('<h2>'+game+'</h2>');
    for (const s of scenes.filter(s => s.game === game).sort((a,b) => a.code.localeCompare(b.code))) {
      html.push('<h3>'+escape(s.name)+'</h3><section>');
      for (const u of units.filter(u => u.s===s)) {
        const r = byCode.get(u.code);
        html.push('<figure>'+(r?.file ? '<a href="'+r.file+'"><img src="'+r.file+'" alt="'+escape(s.name)+'"></a>' : '')+'<figcaption>'+u.code+'<small>'+u.width+'×'+u.height+' · '+escape(r?.error || (r?.file ? r.audit.issues.length+' candidates' : 'Not captured'))+'</small></figcaption></figure>');
      }
      html.push('</section>');
    }
  }
  writeFileSync(join(out,'index.html'),html.join('\n'));
  writeFileSync(join(out,'manifest.json'),JSON.stringify({blocker,exclusions,snapshots,planned:units.map(({code,s,width,height,lang}) => ({code,screen:s.name,target:s.target,width,height,lang})),results},null,2));
}
const origin = new URL(process.env.JOCS_URL || 'http://127.0.0.1:5189');
if (!['localhost','127.0.0.1'].includes(origin.hostname)) throw Error('Use the local Vite server for this checkout');
async function capture(browser,{s,width,height,i,lang,code}) {
  const ua = s.ua === 'ios' ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' : s.ua === 'inapp' ? 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Mobile Safari/537.36 Instagram' : null;
  const touch = i < 5 || i === 8;
  const ctx = await browser.newContext({viewport:{width,height},screen:{width,height},hasTouch:touch,isMobile:touch,locale:lang,serviceWorkers:'block',...(ua && {userAgent:ua})});
  const errors = [];
  try {
    await ctx.route('**/*',r => {
      const url = new URL(r.request().url());
      if (url.origin !== origin.origin) return r.abort();
      if (s.phase === 'fail' && /\/src\/jocs\/.*\/main\.js$/.test(url.pathname)) return r.abort();
      if (s.emptyBoard && url.pathname.endsWith('/ranking-mock.js') && !url.searchParams.has('inventoryOriginal')) {
        url.searchParams.set('inventoryOriginal','1');
        return r.fulfill({ contentType:'text/javascript',body:'export * from '+JSON.stringify(url.href)+'; export const board = async () => [];' });
      }
      if (s.boardError && url.pathname.endsWith('/ranking-mock.js')) return r.abort();
      return r.continue();
    });
    if (s.phase === 'gpu') await ctx.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args) { return /webgl/i.test(type) ? null : original.call(this,type,...args); };
    });
    if (s.progress) await ctx.addInitScript(n => localStorage.setItem('memory-levels-done',String(n)),s.progress);
    const page = await ctx.newPage();
    if (i===2 || i===3) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}});
      await cdp.detach();
    }
    page.setDefaultTimeout(20000);
    page.on('pageerror',e => errors.push(e.message));
    page.on('console',m => { if (m.type()==='error') errors.push(m.text()); });
    const url = new URL(paths[s.game],origin); url.search = 'mute&mock&lang='+lang+'&'+(s.query || '');
    await page.goto(url.href,{waitUntil:'commit'});
    if (s.phase === 'start' || !s.phase) {
      await page.locator('#boot').waitFor({state:'hidden',timeout:60000});
      if (!s.phase && s.game !== 'menu') {
        await page.locator('#tap-start').click();
        await page.locator('body:not(.sp-home):not(.sp-in)').waitFor();
      }
    }
    if (s.ua === 'inapp' && s.code.endsWith('S06') && ['pop','lane'].includes(s.game)) {
      await page.locator('#inapp-hint-menu:modal').waitFor();
      await page.keyboard.press('Escape');
    }
    for (const action of s.actions) {
      if (typeof action === 'function') await action(page);
      else {
        await page.locator(action).first().click();
        if (s.game==='pop' && action==='#play') await page.locator('#help-go').click();
      }
    }
    await page.locator(s.target).first().waitFor({timeout:60000});
    const file = 'shots/'+code+'.png';
    const measured = await page.evaluate(audit,{lang,catWords:CAT_WORDS});
    const actualLang = await page.locator('html').getAttribute('lang');
    if (actualLang !== lang) measured.issues.push({kind:'document language mismatch',selector:'html',detail:{actualLang,lang}});
    await page.screenshot({path:join(out,file),timeout:30000});
    return {code,file,at:new Date().toISOString(),audit:measured,errors};
  } catch(e) { return {code,error:e.message.split('\n')[0],errors}; }
  finally { await ctx.close(); }
}
console.log(out);
snapshots.push(revision());
report();
if (!process.argv.includes('--plan')) {
  try {
    const {checkVersion,withSandboxedBrowser} = await import(pathToFileURL(join(homedir(),'.agents/skills/chrome/scripts/sandboxed-browser.mjs')));
    const floor = process.env.CHROME_MIN;
    if (!floor || !process.env.PW_PROJECT) throw Error('Set CHROME_MIN from the current vendor advisory and PW_PROJECT to a trusted Playwright installation.');
    const installed = execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--version'],{encoding:'utf8'}).match(/\d+\.\d+\.\d+\.\d+/)[0];
    checkVersion(installed,floor);
    await lock();
    await withSandboxedBrowser({minimumChromeVersion:floor,playwrightFrom:process.env.PW_PROJECT},async browser => {
      let previous='';
      for (const u of units) {
        const snapshot=revision();
        const key=JSON.stringify([snapshot.head,snapshot.dirty]);
        if (previous!==key) { snapshots.push(snapshot); previous=key; }
        const result=await capture(browser,u);
        results.push({...result,revision:snapshots.length-1});
        report();
        console.log(u.code,result.error || 'OK');
      }
      const page=await browser.newPage();
      await page.goto(pathToFileURL(join(out,'index.html')).href);
      await page.pdf({path:join(out,'inventory.pdf'),format:'A4',printBackground:true});
      await page.close();
    });
  } catch(e) { blocker=e.message; process.exitCode=1; console.error(blocker); }
  finally { snapshots.push(revision()); report(); }
}
