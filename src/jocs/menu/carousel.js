// Mulassa Games' row of cards: the chosen card fills the hero above (on a phone, the one on the left). Touching a card only
// chooses it, so nobody starts a game by accident; «Juga» in the hero plays (main.js, with chosen()).
import { setupHeroVideo } from './hero-video.js';
import { keyboardNav } from '#plassa/focus.js';
export function setupGamesCarousel(doc = document) {
  const by = id => doc.getElementById(id), row = by('games-grid'), hero = by('games-hero');
  const cards = [...row.querySelectorAll('[data-game]')];
  const heroName = by('games-hero-name'), heroDesc = by('games-hero-desc');
  let on = -1, wheelAt = 0, drag = null, dragged = false, stillTurn = 0, syncQueued = 0;

  const wide = matchMedia('(min-width: 701px)'), art = by('games-hero-art');
  const clip = setupHeroVideo({ video: by('games-hero-video'), wide });
  // Decode the new poster before blending it over the previous game. On a phone only the upright poster is needed.
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let finishFade;
  const showStill = () => {
    const card = cards[on], turn = ++stillTurn; // only the latest request's decode may write: an older, slower one would put a past game's picture back
    if (!card) return;
    const src = card.querySelector('img').getAttribute('src'), poster = clip.poster(card);
    const url = wide.matches ? poster ?? card.dataset.hero ?? src : poster ?? src, probe = new Image();
    const still = wide.matches ? art : by('games-hero-back');
    const put = () => {
      still.src = url;
      clip.show(card);
    };
    probe.src = url;
    const reveal = decoded => {
      if (turn !== stillTurn) return;
      finishFade?.(false); // a blend cut short by this game: its poster goes, its game is never put under the hero
      if (!decoded || !still.src || reduced()) { put(); return; }
      // Fade the decoded poster over the current visual. Both share one mask, even while they overlap.
      probe.className = 'incoming';
      by('games-hero-media').append(probe);
      const fade = probe.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
      const end = finishFade = done => {
        fade.onfinish = finishFade = null;
        fade.cancel();
        if (!done) { probe.remove(); return; }
        put();
        // the still shows its old picture until its new src decodes (iOS: a frame or more): the previous game flashed back
        // behind the new one at the fade's end (owner's recording, 2 Dec 2026). The faded-in poster covers it until then.
        Promise.resolve(still.decode?.()).catch(() => {}).then(() => probe.remove());
      };
      fade.onfinish = () => end(true);
    };
    (probe.decode?.() ?? Promise.resolve()).then(() => reveal(true), () => reveal(false));
  };
  wide.addEventListener?.('change', showStill);
  for (const card of cards) { const poster = clip.poster(card); if (poster) new Image().src = poster; } // ready before a change of game
  const choose = i => {
    if (i === on) return;
    on = i;
    cards.forEach((card, k) => card.classList.toggle('on', k === on));
    const card = cards[on];
    hero.dataset.game = card.dataset.game; // its colour (style.css)
    hero.classList.toggle('soon', 'soon' in card.dataset); // nothing to play yet: no «Juga»
    showStill();
    heroName.textContent = card.querySelector('.sel-card-name').textContent;
    heroDesc.textContent = card.querySelector('.game-desc').textContent;
  };
  const sync = () => {
    const cs = getComputedStyle(row), rest = row.getBoundingClientRect().left + (parseFloat(cs.scrollPaddingLeft) || parseFloat(cs.paddingLeft)); // where the chosen card's left edge rests (the first one, short of it)
    let best = 0, least = Infinity;
    cards.forEach((card, i) => {
      const r = card.getBoundingClientRect(), gap = Math.abs(r.left - rest);
      if (gap < least) { least = gap; best = i; }
    });
    choose(best);
  };
  const fits = () => row.scrollWidth <= row.clientWidth + 1; // a big screen shows every card: nothing scrolls, a click chooses
  const goTo = (i, smooth = !reduced()) => {
    i = Math.max(0, Math.min(cards.length - 1, i));
    if (fits()) { choose(i); return; }
    cards[i].scrollIntoView({ inline: 'start', block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
  };

  row.addEventListener('scroll', () => { syncQueued ||= requestAnimationFrame(() => { syncQueued = 0; sync(); }); }, { passive: true }); // one per frame, not one per scroll event
  row.addEventListener('focusin', e => { const i = cards.indexOf(e.target.closest?.('[data-game]')); if (i >= 0 && i !== on) goTo(i); });
  by('games-menu').addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = cards[Math.max(0, Math.min(cards.length - 1, on + step))];
    next.focus({ preventScroll: true }); goTo(cards.indexOf(next));
  });
  // a mouse wheel moves one card, so a big screen needs no scrollbar
  row.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (performance.now() - wheelAt < 220) return;
    wheelAt = performance.now(); goTo(on + Math.sign(e.deltaY));
  }, { passive: false });
  // mouse drag; touch already scrolls natively
  row.addEventListener('pointerdown', e => { dragged = false; if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, from: row.scrollLeft, moved: false }; });
  const endDrag = () => {
    if (!drag) return;
    dragged = drag.moved; drag = null;
    if (dragged) { row.style.scrollSnapType = ''; goTo(on); }
  };
  addEventListener('pointermove', e => {
    if (!drag) return;
    if (!(e.buttons & 1)) return endDrag(); // released outside the window: no pointerup came
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 4) { drag.moved = true; row.style.scrollSnapType = 'none'; }
    row.scrollLeft = drag.from - dx;
  });
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag); // a touch pan or a system gesture took the pointer
  goTo(0, false); if (!fits()) sync(); // the first game, chosen from the start

  return {
    chosen: () => cards[on],
    // false: this click only chooses (or ended a drag), no game starts. A pointer on a card only ever chooses: «Juga» plays;
    // Enter on the chosen card (a click with no pointer, detail 0) plays too, so the keyboard needs no detour. Only while the
    // keys drive the page: double-tap.js turns a quick second touch into a detail-0 click, and that one must not launch
    take(card, e) {
      if (dragged) { dragged = false; return false; }
      const i = cards.indexOf(card);
      if (i === on && !e?.detail && keyboardNav) return true;
      goTo(i);
      return false;
    },
  };
}
