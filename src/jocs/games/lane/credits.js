// Whose figures run on Lane's road, as mulassa.cat's selector shows them (src/ui/figure-entities.js, figure-catalog.json): the
// Mulassa is the UAF's; the Nans, Gegants and Gegantons are the Ajuntament de Valls's, kept by the UAF. The same marks: Valls's
// arms and the UAF's flame.
import { escutSvg } from '../../../ui/escuts.js';
import { UAF_FLAME } from '../../../ui/uaf-logo.js';

const pill = (mark, name) => `<span class="entity">${mark}<span>${name}</span></span>`;
export function showCredits(el) {
  el.innerHTML = pill(escutSvg('valls'), 'Ajuntament de Valls') + pill(UAF_FLAME, 'UAF'); // i18n-ok: proper names
}
// A phone's home shows only the marks and «Crèdits» (owner, 2 Dec 2026): the link opens a sheet with the home's own block in it,
// put back when it closes. close() is Escape's (main.js back): false when the sheet was not open.
const NOTE = '<svg class="note" viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.8"/><circle cx="16.5" cy="16" r="2.8"/></svg>';
export function creditsSheet() {
  const $ = id => document.getElementById(id), block = document.querySelector('.home-credits'), home = block.parentNode;
  $('credits-marks').innerHTML = escutSvg('valls') + UAF_FLAME + NOTE;
  const close = () => {
    if ($('credits-menu').hidden) return false;
    home.append(block);
    $('credits-menu').hidden = true;
    $('credits-open').focus({ preventScroll: true });
    return true;
  };
  $('credits-open').onclick = () => { $('credits-slot').append(block); $('credits-menu').hidden = false; $('credits-close').focus({ focusVisible: false }); };
  $('credits-close').onclick = close;
  return { close };
}
