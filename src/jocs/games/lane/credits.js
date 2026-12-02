// Whose figures run on Lane's road, as mulassa.cat's selector shows them (src/ui/figure-entities.js, figure-catalog.json): the
// Mulassa is the UAF's; the Nans, Gegants and Gegantons are the Ajuntament de Valls's, kept by the UAF. The same marks: Valls's
// arms and the UAF's flame.
import { escutSvg } from '../../../ui/escuts.js';
import { UAF_FLAME } from '../../../ui/uaf-logo.js';

const pill = (mark, name) => `<span class="entity">${mark}<span>${name}</span></span>`;
export function showCredits(el) {
  el.innerHTML = pill(escutSvg('valls'), 'Ajuntament de Valls') + pill(UAF_FLAME, 'UAF'); // i18n-ok: proper names
}
