// Finish the first home under Plassa's loading cover, including the first paint of the settings sheets.
import { hideBoot, yieldBoot } from '#plassa/boot.js';
import { errors } from '#plassa/errors.js';
import { prepareTap } from '#plassa/tap-start.js';
import { settings } from './account.js';
import { t } from './i18n.js';
import { music, unlock } from './sound.js';

export async function warmRunMaterials(fade, crashFx, draw) {
  window.__gameBootStep = 'warm'; // where a stalled boot stood (plassa/boot-watchdog.js); main.js marks 'world' before
  crashFx.warm(true);
  for (const opacity of [.5, 1]) {
    fade(opacity);
    await draw();
  }
  crashFx.warm(false);
}

// Paint the selected runner, current sky and distance counter together once under the loading cover.
export async function rehearseRun(menu, hud, draw) {
  window.__gameBootStep = 'rehearse';
  menu.hidden = true;
  hud.hidden = false;
  draw();
  await yieldBoot();
  hud.hidden = true;
  menu.hidden = false;
}

export async function prepareHome(lines, rankingUI, roadView, isHome) {
  const sheetsLoad = settings().catch(() => null);
  const sheetsCode = Promise.race([sheetsLoad, new Promise(go => setTimeout(go, 4000, null))]);
  await yieldBoot();
  window.__gameBootStep = 'music';
  await music.prepare();
  window.__gameBootStep = 'fonts';
  await document.fonts.ready;
  window.__gameBootStep = 'ranking';
  await Promise.race([rankingUI.sync().catch(() => {}), new Promise(go => setTimeout(go, 1500))]);
  const sheets = await sheetsCode;
  await yieldBoot(); // mounting the dialogs and painting them each gets its own frame
  window.__gameBootStep = 'sheets';
  await sheets?.warm();
  await yieldBoot();
  let coverGone;
  const arm = prepareTap({
    label: t('home.tap'), onGo: unlock, into: document.getElementById('play').parentElement, title: document.querySelector('.lane-title'),
    uncovered: () => coverGone,
    onIn() {
      roadView.finish();
      sheetsLoad.then(m => { if (isHome()) m?.deviceHint(); });
    },
  });
  await yieldBoot(); // paint the actual invitation before the loading cover starts fading
  window.__gameBootStep = 'lines';
  await lines.finished();
  await new Promise(requestAnimationFrame);
  arm();
  document.documentElement.classList.add('ready');
  // An early tap can unlock audio and fade its button immediately. Lay out the menu after the boot fade paints.
  const boot = document.getElementById('boot');
  const fade = boot.getAnimations().find(a => a.transitionProperty === 'opacity');
  coverGone = Promise.allSettled(fade ? [fade.finished] : []).then(() => {
    hideBoot(boot);
    return yieldBoot();
  });
  errors.start();
  music.home();
}
