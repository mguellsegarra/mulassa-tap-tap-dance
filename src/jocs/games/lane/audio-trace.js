// Dev-only on-screen trace of Lane's audio life, for an iPhone with no inspector at hand: /jocs/lane/?audiotrace on a dev
// host (core/flags.js: the flag never passes on mulassa.cat). Off, every export does nothing and no listener is added.
import { Q } from '../../../core/flags.js';

const ON = Q.has('audiotrace'), lines = [];
let box = null;
const act = () => { const u = navigator.userActivation; return `act=${u ? `${+u.isActive}/${+u.hasBeenActive}` : '?'} focus=${+document.hasFocus()}`; };
function show(msg) {
  lines.unshift(`${(performance.now() / 1000).toFixed(2)} ${msg}`); // newest on top: a screenshot always shows the latest
  if (lines.length > 30) lines.pop();
  if (!box && document.body) {
    box = document.createElement('pre');
    box.style.cssText = 'position:fixed;z-index:2147483647;left:0;right:0;top:env(safe-area-inset-top);margin:0;padding:4px 6px;max-height:45vh;overflow:hidden;'
      + 'font:10px/1.25 ui-monospace,monospace;color:#0f0;background:#000c;pointer-events:none;white-space:pre-wrap';
    document.body.append(box);
  }
  if (box) box.textContent = lines.join('\n');
}
export const trace = ON ? show : () => {};
// who called: the handlers between the event and here (dev server, unminified), e.g. onBlur@page-leave.js
export const traceWhy = ON ? msg => show(`${msg} <- ${(new Error().stack ?? '').split("\n").slice(2, 7)
  .map(f => f.trim().replace(/https?:\/\/\S*\//, '').replace(/\?[^:]*/, '')).join(' < ')}`) : () => {};
// its state changes, and every resume()/suspend() (page-audio's wake and hush end in them) with what the browser answered
export function traceContext(ctx) {
  if (!ON) return;
  show(`ctx new ${ctx.state} ${act()}`);
  ctx.addEventListener('statechange', () => show(`ctx -> ${ctx.state}`));
  for (const k of ['resume', 'suspend']) {
    const f = ctx[k].bind(ctx);
    ctx[k] = () => {
      show(`ctx.${k}() from ${ctx.state} ${act()}`);
      const p = f();
      p.then(() => show(`ctx.${k} ok -> ${ctx.state}`), e => show(`ctx.${k} FAILED ${e.name}`));
      return p;
    };
  }
  // a long buffer starting is music (the home loop, a song), never an effect (their noise is 1 s)
  const make = ctx.createBufferSource.bind(ctx);
  ctx.createBufferSource = () => {
    const s = make(), start = s.start.bind(s);
    s.start = (...a) => { if (s.buffer?.duration > 5) show(`music source.start ${s.buffer.duration.toFixed(1)}s ctx=${ctx.state}`); return start(...a); };
    return s;
  };
}
if (ON) {
  for (const t of ['blur', 'focus', 'pagehide', 'pageshow']) {
    addEventListener(t, e => {
      if (e.target !== window) return;
      show(`win ${t}${'persisted' in e ? ` persisted=${+e.persisted}` : ''} hidden=${+document.hidden} ${act()}`);
    });
  }
  document.addEventListener('visibilitychange', () => show(`visibility ${document.visibilityState}`));
  document.addEventListener('freeze', () => show('freeze'));
  for (const t of ['touchstart', 'touchend', 'pointerup', 'click']) {
    addEventListener(t, e => show(`${t} ${e.target?.id || e.target?.nodeName || '?'} ${act()}`), true);
  }
}
