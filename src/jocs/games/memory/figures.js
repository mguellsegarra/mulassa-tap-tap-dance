// The Valls figures and the levels. Names from mulassa-tap-tap-dance's catalogue and uaf.cat/seguici-ceremonial.
// Pictures in public/jocs/memory/cards (masters in the bestiari-memory project; sources in docs/jocs/memory-sources.md).
const f = (id, name) => ({ id, name });
const mulassa = f('mulassa-valls', 'Mulassa'), drac = f('drac-valls', 'Drac'),
  bouTradicional = f('bou-tradicional-valls', 'Bou Tradicional'), bouValls = f('bou-valls', 'Bou de Valls'), // i18n-ok: figure names
  // i18n-ok: figure names, the same in every language
  os = f('os-trabucaires-valls', 'Ós'), basilisc = f('basilisc-valls', 'Basilisc'), lleo = f('lleo-valls', 'Lleó'),
  aliga1991 = f('aliga-valls', 'Àliga de 1991'), aligaBarroca = f('aliga-barroca-valls', 'Àliga barroca'); // i18n-ok: figure names

// Easiest first (their names: locales/*.json level.<id>): more cards each time, and at the same count the figures that look alike come last.
export const LEVELS = [
  { id: 'primers', figures: [mulassa, drac, os, aliga1991] },
  { id: 'bestiari', figures: [mulassa, drac, bouTradicional, os, aliga1991, aligaBarroca, basilisc, lleo, bouValls] },
  { id: 'calcotada', figures: [ // i18n-ok: figure names, the same in every language
    f('cap-tomaquet', 'Tomàquet'), f('cap-all', 'All'), f('cap-ametlla', 'Ametlla'), f('cap-avellana', 'Avellana'), f('cap-nyora', 'Nyora'), // i18n-ok: figure names, the same in every language
    f('cap-julivert', 'Julivert'), f('cap-sal', 'Sal'), f('cap-pebre', 'Pebre'), f('cap-oli', 'Oli'), f('cap-vinagre', 'Vinagre'),
    f('gegant-antonet', 'Antonet'), f('geganta-angelina', 'Angelina')] },
  { id: 'gegants', figures: [ // i18n-ok: figure names, the same in every language
    // i18n-ok: figure names, the same in every language
    f('gegant-calcot', 'Gegant del Calçot'), f('gegant-campanar', 'Gegant del Campanar'), f('elionor', 'Elionor d’Aragó'), f('pere-lusignan', 'Pere de Lusignan'),
    f('pau-galceran', 'Pau Galceran'), f('isabel-galceran', 'Isabel de Galceran'), f('gegant-antonet', 'Antonet'), f('geganta-angelina', 'Angelina'),
    // i18n-ok: figure names, the same in every language
    f('gegant-porra', 'Gegant de la Porra'), f('geganta', 'Geganta'), f('vella-quaresma', 'Vella Quaresma'),
    // i18n-ok: figure names, the same in every language
    f('carnaval-porra', 'Gegant de la Porra de Carnaval'), f('carnaval-geganta', 'Geganta de Carnaval')] },
  { id: 'nans-gegants', figures: [
    f('nan-alcalde', 'Alcalde'), f('nan-jaia', 'Jaia'), f('nan-dona-ullet', 'Dona de l’Ullet'), f('nan-barret-verd', 'Barret Verd'), // i18n-ok: figure names, the same in every language
    f('nan-sabater', 'Sabater'), f('nan-catala', 'Català'), f('nan-noia-maca', 'Noia Maca'), f('nan-arlequi', 'Arlequí'), // i18n-ok: figure names, the same in every language
    f('nan-armats', 'Armats'), f('nan-regidors', 'Regidors'),
    f('gegant-porra', 'Gegant de la Porra'), f('geganta', 'Geganta'), f('lladrefaves', 'Lladrefaves'), f('gegantona', 'Gegantona')] }, // i18n-ok: figure names, the same in every language
  { id: 'gegantons', figures: [
    // i18n-ok: figure names, the same in every language
    f('manotes-arlequi', 'Arlequí de la Pessigolla'), f('bruixa-ursula', 'Bruixa Úrsula'), f('ogre-grifoll', 'Grifoll'), f('ogre-gironella', 'Gironella'), f('ogre-pauetet', 'Pauetet'),
    // i18n-ok: figure names, the same in every language
    f('carmen-bombera', 'Carmen la Bombera'), f('avia-carme', 'Àvia Carme'), f('bandoler-pera', 'Bandoler La Pera'), f('pere-gros', 'Pere el Gros'), f('margarida-lusignan', 'Margarida de Lusignan'),
    f('astaroth', 'Astaroth'), f('manotes-milionari', 'Milionari'), f('manotes-bruixot', 'Bruixot'), f('home-nassos', 'Home dels Nassos')] },
  { id: 'seguici', cards: 30, figures: [mulassa, drac, bouTradicional, os, aliga1991, aligaBarroca, basilisc, lleo, bouValls,
    f('nans-valls', 'Nans'), f('gegants-ciutat-valls', 'Gegants'), f('cavallets-valls', 'Cavallets'), f('diables-valls', 'Diables'),
    // i18n-ok: figure names, the same in every language
    f('gitanes-valls', 'Gitanes'), f('primera-valls', 'Ball de la Primera'), f('moixiganga-valls', 'Moixiganga'),
    // i18n-ok: figure names, the same in every language
    f('aligons-valls', 'Aligons'), f('colla-vella-valls', 'Colla Vella'), f('colla-joves-valls', 'Colla Joves')] },
];
// The last level draws 16 pairs from all the figures. Its 32 cards fit on a 320×568 phone.
LEVELS.push({ id: 'barreja', cards: 32, figures: [...new Map(LEVELS.flatMap(l => l.figures).map(x => [x.id, x])).values()] });
export const pictureOf = figure => `/jocs/memory/cards/${figure.id}.jpg`;
