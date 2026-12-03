// Leaving the page: hidden, the window losing focus (another app, Control Centre, the URL bar, devtools),
// pagehide (bfcache) or freeze. A run must pause then, sound or not (mulassa.cat's ui/pause-actions.js);
// page-audio.js stops the sound on the same events.
export const pageActive = () => !document.hidden && document.hasFocus();
export function onPageLeave(fn) {
  const check = () => { if (!pageActive()) fn(); };
  // WebKit/iOS Safari can leave document.hasFocus() true during window blur (Control Centre, overlays); blur does not bubble.
  const onBlur = e => { if (!e || !e.bubbles || e.target === globalThis) fn(); };
  document.addEventListener('visibilitychange', check);
  document.addEventListener('freeze', fn);
  addEventListener('blur', onBlur);
  addEventListener('pagehide', fn);
}
