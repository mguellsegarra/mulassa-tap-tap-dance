// A browser lets a page sound only after a tap or a key on it: fn runs on every one, so the first the browser counts unlocks
// the audio. iOS counts a touch's end as the tap, not its start.
// A tap that leaves the page (a link, or a button marked data-leaves) unlocks nothing: its music sounded a moment and was cut
// by the next page (owner, 2 Dec 2026).
export function onEveryGesture(fn) {
  const pass = e => { if (!e.target?.closest?.('a[href], [data-leaves]')) fn(e); };
  for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, pass, true);
}
