// In the app (the native launcher behind), a game's way out is a home button held down for a moment, as a console's: a stray
// tap on the home never drops the player out of the game. A short tap says how; a key press (Enter, Space) or an assistive
// activation leaves at once. Plassa draws it, the same in every game: top-left from the safe area, one size per breakpoint
// (--home-size, --home-edge; a game aligns its ⚙ to them under html[data-app-home]). The game's own exit is marked
// data-app="home" (native.js hides it in the launcher). The website keeps its own link: the caller only calls this with IN_LAUNCHER.
import { haptic } from './haptics.js';

export const HOLD_MS = 800;
// Lucide's house (ISC): soft corners, the settings gear's weight
const HOUSE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" '
  + 'stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 '
  + '2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const HALO = '<svg class="hold-halo" viewBox="0 0 64 64" aria-hidden="true"><circle class="trk" cx="32" cy="32" r="27"/>'
  + '<circle class="arc" cx="32" cy="32" r="27" pathLength="100"/></svg>';
// A finger hides a 44 px button whole, so the hold shows around it: a halo wider than the fingertip and the tip as a bar that fills.
// Both live in <body>, fixed, so no button clips them
const CSS = `:root{--home-size:44px;--home-edge:12px}
@media (min-width:520px) and (min-height:520px){:root{--home-size:52px;--home-edge:14px}}
.round-btn.app-home{position:absolute;z-index:3;top:calc(var(--home-edge) + env(safe-area-inset-top));left:calc(var(--home-edge) + env(safe-area-inset-left));
width:var(--home-size);height:var(--home-size);margin:0;padding:0;display:inline-flex;align-items:center;justify-content:center;pointer-events:auto;cursor:pointer}
.round-btn.app-home svg{width:calc(var(--home-size) * .55);height:calc(var(--home-size) * .55)}
.hold-home{-webkit-tap-highlight-color:transparent;touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;transition:transform .1s ease-out}
.hold-home.holding{transform:scale(.93)}
.hold-halo{position:fixed;z-index:20;rotate:-90deg;opacity:0;scale:.9;transition:opacity .12s,scale .12s ease-out;pointer-events:none;filter:drop-shadow(0 3px 8px #0009)}
.hold-halo.on{opacity:1;scale:1}
.hold-halo .trk{fill:none;stroke:#2a1a10eb;stroke-width:9.5}
.hold-halo .arc{fill:none;stroke:var(--accent,#f5c518);stroke-width:5.8;stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:96}
.hold-halo.on .arc{animation:hold-arc ${HOLD_MS}ms linear forwards}
.hold-tip{position:fixed;z-index:20;box-sizing:border-box;display:inline-flex;align-items:center;height:38px;padding:0 16px;border:2px solid var(--ink,#2a1a10);
border-radius:999px;background:#fff3d6;color:var(--ink,#2a1a10);overflow:hidden;isolation:isolate;
font:800 14.5px/1 'Baloo 2',system-ui,sans-serif;white-space:nowrap;box-shadow:0 5px 16px #0009;opacity:0;transition:opacity .16s;pointer-events:none}
.hold-tip.on{opacity:1}
.hold-tip i{position:absolute;inset:0;z-index:-1;background:var(--accent,#f5c518);transform-origin:0 50%;transform:scaleX(.04);transition:transform .18s ease-out}
.hold-tip.holding i{animation:hold-fill ${HOLD_MS}ms linear forwards}
@keyframes hold-arc{from{stroke-dashoffset:96}to{stroke-dashoffset:0}}
@keyframes hold-fill{from{transform:scaleX(.04)}to{transform:scaleX(1)}}
@media (prefers-reduced-motion:reduce){.hold-home,.hold-halo{transition:none}}`;
const GAP = 14, EDGE = 12, SLOP = 12, HALO_BLEED = 20, POINTER_CLICK_MS = 800;
let styled = false;

// The game's home button, drawn in `into` (the game's menu: it hides with it, never shown during play); label: its name,
// hint: the short tap's words, leave: back to the launcher. The game's own round button look (.round-btn), as its ⚙
export function appHome({ label, hint, leave, into }) {
  const el = Object.assign(document.createElement('button'), { type: 'button', className: 'round-btn app-home', innerHTML: HOUSE });
  el.setAttribute('aria-label', label);
  into.append(el);
  holdToHome(el, { hint, leave });
  document.documentElement.toggleAttribute('data-app-home', true);
  return el;
}

export function holdToHome(el, { hint, leave }) {
  if (!styled) { document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); styled = true; }
  el.classList.add('hold-home');
  el.setAttribute('aria-description', hint); // the hold is said as a description, as keys leave at once
  document.body.insertAdjacentHTML('beforeend', HALO);
  const halo = document.body.lastElementChild;
  const tip = Object.assign(document.createElement('span'), { className: 'hold-tip' });
  tip.append(document.createElement('i'), hint); // the fill behind the words
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);

  let timer = 0, midTimer = 0, tipTimer = 0, pointer = null, pointerAt = -1e9, leaving = false;
  const stop = () => {
    clearTimeout(timer); clearTimeout(midTimer); timer = midTimer = 0; pointer = null;
    el.classList.remove('holding'); halo.classList.remove('on'); tip.classList.remove('holding');
  };
  // only a home still on screen with nothing over it leaves: a run started or a sheet opened by another finger cancels the hold
  // (a cover or a sheet over it, or the menu gone: the page's top element at its middle is no longer the button)
  const actionable = () => {
    const r = el.getBoundingClientRect(), top = r.width && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && el.contains(top) && !document.querySelector('dialog[open]');
  };
  const go = () => { stop(); tip.classList.remove('on'); if (!leaving && actionable()) { leaving = true; setTimeout(() => { leaving = false; }, 2000); haptic('hit'); leave(); } }; // once per exit
  const place = (x, y) => Object.assign(tip.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px` });
  // beside it, towards the screen's middle; over the corner's other buttons or a title (a narrow phone, a long language) or off
  // the screen: below it, flush with the corner's edge (by their boxes: a title often takes no pointer, so a hit test misses it)
  const placeTip = () => {
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, end = r.left > innerWidth / 2;
    place(end ? r.left - GAP - w : r.right + GAP, r.top + (r.height - h) / 2);
    const t = tip.getBoundingClientRect(), meets = q => q.width > 0 && q.left - 4 < t.right && q.right + 4 > t.left && q.top < t.bottom && q.bottom > t.top;
    const under = [...document.querySelectorAll('button, a, svg, img')].some(n => !el.contains(n) && !halo.contains(n) && meets(n.getBoundingClientRect()));
    if (under || t.left < EDGE || t.right > innerWidth - EDGE) {
      const x = end && r.right > innerWidth - 88 ? innerWidth - EDGE - w : !end && r.left < 88 ? r.left : r.left + (r.width - w) / 2;
      place(Math.max(EDGE, Math.min(x, innerWidth - EDGE - w)), r.bottom + GAP);
    }
  };
  const placeHalo = () => {
    const r = el.getBoundingClientRect(), s = Math.round(Math.max(r.width, r.height) + HALO_BLEED);
    Object.assign(halo.style, { width: `${s}px`, height: `${s}px`, left: `${Math.round(r.left + (r.width - s) / 2)}px`, top: `${Math.round(r.top + (r.height - s) / 2)}px` });
  };
  // a short tap leaves the words up a moment
  const showTip = () => { placeTip(); tip.classList.add('on'); clearTimeout(tipTimer); tipTimer = setTimeout(() => tip.classList.remove('on'), 2200); };
  el.addEventListener('pointerdown', e => {
    pointerAt = e.timeStamp;
    if (e.button || pointer !== null) return; // one finger holds; a second one changes nothing
    pointer = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    clearTimeout(tipTimer); placeHalo(); placeTip();
    el.classList.add('holding'); halo.classList.add('on'); tip.classList.add('on', 'holding');
    haptic('tap'); midTimer = setTimeout(() => haptic('tap'), HOLD_MS / 2); // felt under the finger too; the exit's own is 'hit'
    timer = setTimeout(go, HOLD_MS);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    // the release's time too: its click comes after it, a long hold's well past the press
    el.addEventListener(type, e => { pointerAt = e.timeStamp; if (e.pointerId !== pointer) return; const held = type === 'pointerup' && timer; stop(); if (held) showTip(); });
  }
  // a finger sliding off the button (beyond a small slop) lets it go, as a native button's press does
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== pointer) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left - SLOP || e.clientX > r.right + SLOP || e.clientY < r.top - SLOP || e.clientY > r.bottom + SLOP) abort();
  });
  const abort = () => { stop(); tip.classList.remove('on'); };
  addEventListener('visibilitychange', abort); addEventListener('blur', abort);
  // the tip leaves with any other press or key (a cover opening over the home must not keep it on top)
  const hideTip = e => { if (!el.contains(e.target)) tip.classList.remove('on'); };
  addEventListener('pointerdown', hideTip, true); addEventListener('keydown', hideTip, true);
  el.addEventListener('contextmenu', e => e.preventDefault()); // a long press opens no link menu
  el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); go(); } });
  // a click from a finger or a mouse is the hold's (above); a script's (the double-tap guard's, double-tap.js) is not the
  // player's. An assistive activation (VoiceOver, TalkBack, switch control) leaves at once: a trusted click with no pointer
  // type, or, where clicks carry none (older WebKit), one with no finger or mouse just before it
  el.addEventListener('click', e => {
    e.preventDefault(); e.stopImmediatePropagation();
    const noPointer = e.pointerType === '' || (e.pointerType === undefined && e.timeStamp - pointerAt > POINTER_CLICK_MS);
    if (e.isTrusted && noPointer) go();
  }, { capture: true });
}
