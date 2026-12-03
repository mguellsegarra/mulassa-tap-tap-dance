// Player input (pointer swipe/tap with pointerId isolation, keyboard) and iOS Safari dim tracking for Mulassa Lane.

export function setupControls({ canvas, isRunning, onMove, onBack }) {
  let pointer = null;
  const clear = () => { pointer = null; };
  // a swipe moves her as soon as it is one (24 px, more across than down); a short tap moves her to its side of the screen
  canvas.addEventListener('pointerdown', e => {
    if (!isRunning() || pointer) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now(), used: false };
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!pointer || pointer.id !== e.pointerId || pointer.used) return;
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    if (Math.abs(dx) <= 24 || Math.abs(dx) <= Math.abs(dy)) return;
    pointer.used = true;
    onMove(dx > 0 ? 1 : -1);
  });
  canvas.addEventListener('pointerup', e => {
    if (!pointer || pointer.id !== e.pointerId) return;
    const p = pointer;
    pointer = null;
    if (p.used || performance.now() - p.time > 350 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 18) return;
    onMove(e.clientX < innerWidth / 2 ? -1 : 1);
  });
  canvas.addEventListener('pointercancel', e => { if (pointer?.id === e.pointerId) pointer = null; });
  addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') onMove(-1);
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') onMove(1);
    else if (e.key === 'Escape') onBack();
  });
  return { clear };
}

// Back-to-games link: replaces this page (location.replace) unless opened in a new tab; shows «Més jocs!» on direct entry.
export function setupExitLink(el, { capApp, exitGame, moreLabel }) {
  el.addEventListener('click', e => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    exitGame(el.href);
  });
  if (!capApp && (!document.referrer.startsWith(`${location.origin}/`) || performance.getEntriesByType('navigation')[0]?.type === 'reload')) {
    el.classList.add('more');
    el.querySelector('.exit-tip').textContent = moreLabel;
  }
}

// iOS Safari bar tinting without :has() on <html> (docs/agents/graphics.md): tracks whether any dimming cover is open.
export function watchDim(ids, onChange) {
  const sync = () => {
    const dimmed = ids.some(id => {
      const el = document.getElementById(id);
      return el && !el.hidden && !(id === 'end-menu' && el.classList.contains('shot'));
    });
    document.documentElement.toggleAttribute('data-dim', dimmed);
    onChange?.(dimmed);
  };
  const obs = new MutationObserver(sync);
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) obs.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
  }
  sync();
}
