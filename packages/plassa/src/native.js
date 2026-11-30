// Inside the Capacitor app (branch poc/capacitor) the native plugins, through the bridge Capacitor injects before any
// script; on the web every export is a no-op. Read through the bridge, not imported, so the web bundle carries nothing.
import { store } from './storage.js';

const capPlugins = globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor.Plugins : null;
export const CAP_APP = !!capPlugins;
export const nativeHaptics = capPlugins?.Haptics ?? null;
// The app locks what the web can only ask for with the «gira» cover (phones upright, tablets and free play sideways).
export const nativeLock = orientation => capPlugins?.ScreenOrientation?.lock({ orientation }).catch(() => {});
capPlugins?.StatusBar?.hide().catch(() => {});
// Low Power Mode (iOS) / Battery Saver (Android), from the app's own plugin (SceneDelegate.swift, PowerPlugin.java): the web only
// guesses the first from its frames (render-quality.js) and cannot see the second. Asked once, then told on every change.
export const lowPowerState = { on: false };
capPlugins?.Power?.isLowPower().then(r => { lowPowerState.on = r.lowPower; }, () => {});
capPlugins?.Power?.addListener('change', r => { lowPowerState.on = r.lowPower; });
// Android's back button (the App plugin: once it is listened to, Capacitor no longer goes back in the history by itself, which
// left a run for the games menu): the open sheet first, as Escape would close it, then the page's own step back.
export function onNativeBack(stepBack) {
  capPlugins?.App?.addListener('backButton', () => {
    const sheet = [...document.querySelectorAll('dialog[open]')].pop(), cancel = new Event('cancel', { cancelable: true });
    if (!sheet) stepBack(); else if (sheet.dispatchEvent(cancel)) sheet.close();
  });
}
// The launch screen stays up (capacitor.config.json launchAutoHide: false) until the games menu is whole, so the app opens
// straight onto it, never onto a white web view; the boot watchdog lifts it too when it shows its error card.
export const hideSplash = () => capPlugins?.SplashScreen?.hide().catch(() => {});
// The app covered by the system without being left (Control Center or a call on iOS, Android's notification shade): the page
// is told nothing (it stays visible and focused), so a run would go on under it. iOS: the App plugin's inactive state;
// Android: the window losing focus (MainActivity.java). A run pauses on either, as on leaving the page (page-leave.js).
export function onAppInactive(fn) {
  if (!capPlugins) return;
  capPlugins.App?.addListener('appStateChange', s => { if (!s.isActive) fn(); });
  addEventListener('nativeblur', fn);
}
export const leaveApp = () => capPlugins?.App?.minimizeApp().catch(() => {}); // the games menu's back: Android's home, the app kept
// The app's native launcher (ios/App/App/Launcher): a game's way out closes it there. The website, and an app without
// the launcher, go to the page given, as before.
export const exitGame = path => (capPlugins?.Mulassa ? capPlugins.Mulassa.exitToLauncher() : location.replace(path));
// The launcher's snapshot (GameHost.swift tellShell, GameSession.kt LauncherShell), set before any script: what the app already
// does for every game. Anything marked data-app="<what>" (music, language, account, feedback, about) is hidden when the app
// covers it, so a game never branches on the app itself; the website gets no snapshot and shows everything as before.
// "home" is always covered in the launcher: Plassa draws the one way back there (home-hold.js appHome), not the game's exit.
export const IN_LAUNCHER = !!capPlugins?.Mulassa;
let shell = IN_LAUNCHER ? globalThis.__mulassaShell ?? null : null;
const covers = new Set();
export const appCovers = (...what) => what.every(w => covers.has(w));
// the launcher's own switches the games follow too: its UI sound (ui-sound.js) and its vibration (haptics.js)
export const appOff = what => shell?.[what] === false;
function applyShell(s) {
  shell = s;
  for (const w of [...(s?.covers ?? []), ...(IN_LAUNCHER ? ['home'] : [])]) if (/^[a-z]+$/.test(w)) covers.add(w);
  if (!covers.size) return;
  document.documentElement.dataset.covers = [...covers].join(' '); // lets a page close the gap a hidden button leaves (select-chrome.css)
  document.head.append(Object.assign(document.createElement('style'), { textContent: `${[...covers].map(w => `[data-app="${w}"]`).join(',')}{display:none!important}` }));
}
applyShell(shell);
// An Android WebView that runs no document-start script (before Chrome 89-ish): the same snapshot asked through the bridge.
// The page has read its language and music at boot by then, so a changed one is saved and the page loads again, once
// (native-shell.md, contract 4: the snapshot before boot); the rest applies as it answers.
const BOOTSTRAP_RELOAD = 'shell-bootstrap-reload';
const shellBootstrap = IN_LAUNCHER && !shell ? capPlugins.Mulassa.bootstrap?.() : null;
let applyingShell = shellBootstrap?.then(s => {
  const want = { 'ui-language-v1': [String(s.language ?? 'ca'), 'ca'], 'menu-music': [s.music === false ? 'off' : 'on', 'on'] }; // [value, what none reads as]
  let stale = false;
  try {
    for (const [k, [v, none]] of Object.entries(want)) {
      if ((localStorage.getItem(k) ?? none) !== v) stale = true;
      localStorage.setItem(k, v);
    }
    if (stale && !sessionStorage.getItem(BOOTSTRAP_RELOAD)) { sessionStorage.setItem(BOOTSTRAP_RELOAD, '1'); location.reload(); return; }
    sessionStorage.removeItem(BOOTSTRAP_RELOAD);
  } catch { /* no storage: this page keeps what it read */ }
  applyShell(s);
}, () => {}).finally(() => { applyingShell = null; });
// A game asking for the account (sign in, name, profile): the launcher's own sheet over the game once it covers the account
// (native-shell.md, contracts 1 and 7), then `back` with its answer ({ completed, never }), as a closed web sheet calls it;
// a cancelled sheet skips it. mulassa.cat's web sheets otherwise, and when the bridge refuses (an older app without the
// method): the player always gets a sheet.
let asking = null; // one launcher sheet at a time: a second ask while it is up (Pop's end-sheet tap and its timed prompt) joins it
export const askAccount = (what, back, web) => {
  if (applyingShell) return applyingShell.then(() => askAccount(what, back, web));
  if (!appCovers('account')) return web();
  return (asking ??= Promise.resolve().then(() => capPlugins.Mulassa.openAccount({ what }))
    .then(r => { if (r?.completed !== false) back?.(r); }, () => { if (!(shell?.sessionVersion >= 1)) return web(); })
    .finally(() => { asking = null; }));
};
// Live updates (Capgo updater, manual mode): the app runs the web it carries; update-watch.js downloads the site's newer
// build and switches to it, both only when the page is quiet. Never queued with next(): the plugin applies a queued bundle
// whenever the app goes to the background, mid-run too. A bundle that never says it is ready is rolled back (appReadyTimeout).
const liveUpdater = capPlugins?.CapacitorUpdater, LIVE_UPDATE_URL = (import.meta.env ?? {}).VITE_LIVE_UPDATE_URL;
export const LIVE_UPDATES = !!(liveUpdater && LIVE_UPDATE_URL);
// Also from the app's resting page (app/rest.html): the bundle it switched to stays without a game being opened. shortcut: a bundle
// whose games break but whose resting page loads is not rolled back (owner, 27 Nov 2026); revisit before the public release.
liveUpdater?.notifyAppReady().catch(() => {});
// The site publishes app-bundle.json ({ build, manifest }: each file with its SHA-256, tools/deploy/app-bundle.mjs); the plugin
// fetches from the site only the files it lacks. Answers the id of the downloaded bundle to switch to, or null when none.
export async function checkLiveUpdate(updater = liveUpdater, base = LIVE_UPDATE_URL) {
  if (!base) return null; // a build with no site, and no debug site typed (live-rest.js)
  // A rolled-back bundle is deleted by the plugin and its failure reported once: kept here, or every launch would retry it.
  // Asked apart and first, so an offline check does not lose the report.
  const failed = await updater.getFailedUpdate().catch(() => null);
  const bad = new Set(readFailedBuilds()); if (failed?.bundle?.version) { bad.add(failed.bundle.version); saveFailedBuilds([...bad]); }
  const at = url => fetch(url, { cache: 'no-store' }).then(r => r.json());
  const [here, there, { bundles = [] } = {}] = await Promise.all([at('/version.json'), at(`${base}/app-bundle.json`), updater.list()]);
  if (!there.build || there.build === here.build || bad.has(there.build) || !isNewerBuild(there, here)) return null;
  // downloaded on an earlier check: one the launcher could not switch to yet (pending), or one used before (success)
  const have = bundles.find(b => b.version === there.build && (b.status === 'success' || b.status === 'pending'));
  if (have) return have.id;
  const manifest = there.manifest.map(f => ({ ...f, download_url: `${base}/${encodeURI(f.file_name)}` }));
  return (await updater.download({ url: `${base}/app-bundle.json`, version: there.build, manifest })).id; // url: required, unused
}
// Only forwards (vite.config.js `seq`); a build from before `seq` existed compares as before: any other build.
export const isNewerBuild = (there, here) => !(there.seq > 0 && here.seq > 0) || there.seq > here.seq;
// set() reloads the web view at the app's start (Android) or at the root, which index.html sends on to Mulassa Games: the
// first plassa page to load goes back to the page that applied the update.
const LIVE_RETURN_KEY = 'live-update-return', liveReturn = store.get(LIVE_RETURN_KEY);
store.remove(LIVE_RETURN_KEY);
if (/^\/(?!\/)[\w/.-]*$/.test(liveReturn?.split('?')[0]) && liveReturn !== location.pathname + location.search) location.replace(liveReturn);
export function applyLiveUpdate(id, updater = liveUpdater) {
  store.set(LIVE_RETURN_KEY, location.pathname + location.search);
  return updater.set({ id });
}
const FAILED_BUILDS_KEY = 'live-update-failed';
function readFailedBuilds() { try { return JSON.parse(store.get(FAILED_BUILDS_KEY)) ?? []; } catch { return []; } }
const saveFailedBuilds = builds => store.set(FAILED_BUILDS_KEY, JSON.stringify(builds.slice(-20)));
// Android's WebView has no navigator.share: the Share plugin stands in for it (share-ui.js), the image first written to the
// app's cache, since the plugin shares a file's address. Closing the system sheet reads as the web's AbortError.
const asBase64 = file => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = ko; r.readAsDataURL(file); });
export const shareNav = capPlugins?.Share && typeof globalThis.navigator?.share !== 'function' ? {
  canShare: () => true,
  async share({ files: [file] = [], text, url }) {
    const files = file ? [(await capPlugins.Filesystem.writeFile({ path: file.name, data: await asBase64(file), directory: 'CACHE' })).uri] : undefined;
    await capPlugins.Share.share({ text, url, files }).catch(e => { throw /cancel/i.test(e?.message) ? new DOMException('closed', 'AbortError') : e; });
  },
} : globalThis.navigator;
