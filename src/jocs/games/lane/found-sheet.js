// The Àlbum de topades: its sheet (#found-menu), the home's button to it and the end sheet's line for a first crash
// (main.js says when she crashes and when the end shows); one tile per kind of found.js, by group. A found one shows
// its portrait (public/jocs/lane/found/, tools/jocs/lane-thumbs.mjs) and name, a pending one its silhouette, an epic a «?» and
// the metres it comes from. Drawn on each opening: a few dozen tiles.
import { GROUPS, FROM, SECRET, createFound } from './found.js';

const $ = id => document.getElementById(id);
const IMG = '/jocs/lane/found/';

// name(kind): its name on the sheet; t: the game's words
export function setupFoundSheet({ name, t }) {
  const menu = $('found-menu'), found = createFound();
  let back = null, fresh = null; // where the focus goes when it closes; the kind a first crash just found
  const showCount = () => { $('menu-found-n').textContent = `${found.size}/${found.total}`; };
  function tile(kind) {
    const n = found.count(kind), secret = SECRET.has(kind) && !n, label = secret ? t('found.secret') : name(kind);
    const art = secret ? '<b class="found-q" aria-hidden="true">?</b>' : `<img src="${IMG}${kind}${n ? '' : '-s'}.webp" alt="" width="96" height="96" loading="lazy" decoding="async">`;
    const sub = n ? `×${n}` : FROM[kind] ? t('found.from', { m: FROM[kind].toLocaleString('ca') }) : '';
    return `<li class="found-tile${n ? ' on' : ''}${SECRET.has(kind) ? ' epic' : ''}" data-kind="${kind}">${art}<span class="found-name">${label}</span><span class="found-sub">${sub}</span></li>`;
  }
  function draw() {
    $('found-count').textContent = `${found.size}/${found.total}`;
    $('found-list').innerHTML = GROUPS.map(g => {
      const got = g.kinds.filter(k => found.count(k)).length;
      const head = `<h3><span>${t(`found.group.${g.id}`)}</span><span class="count">${got}/${g.kinds.length}</span></h3>`;
      return `<li class="found-group">${head}<ol class="found-grid">${g.kinds.map(tile).join('')}</ol></li>`;
    }).join('');
  }
  function close() {
    menu.hidden = true;
    back?.focus({ focusVisible: false });
  }
  // kind: the tile to bring into view (a new find)
  function open(kind, from) {
    back = from ?? document.activeElement;
    draw();
    menu.hidden = false;
    menu.querySelector(`[data-kind="${kind}"]`)?.scrollIntoView({ block: 'center' });
    $('found-close').focus({ focusVisible: false });
  }
  $('menu-found').onclick = e => open(null, e.currentTarget);
  $('found-close').onclick = close;
  $('end-found').onclick = e => open(fresh, e.currentTarget);
  showCount();
  return {
    open, escape: () => !menu.hidden && (close(), true),
    // she hit `kind`: → whether it is a first
    crashed(kind) { fresh = found.add(kind) ? kind : null; showCount(); return !!fresh; },
    // the end sheet's head: the name of what she hit (kind; none: time's up) under «Has xocat contra», or a first's line
    endHead(kind) {
      const hit = !!kind, line = hit && fresh;
      $('end-title').textContent = hit ? name(kind) : t('end.title');
      $('end-hit').hidden = !hit;
      $('end-found').hidden = !line;
      $('end-hit').firstElementChild.hidden = !!line;
      if (line) $('end-found').textContent = t('found.new', { n: found.size, total: found.total });
      fresh = hit ? fresh : null;
    },
  };
}
