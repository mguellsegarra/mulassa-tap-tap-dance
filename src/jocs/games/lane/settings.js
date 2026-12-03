// ⚙ Configuració on Lane's home: the games' settings (src/jocs/settings.js) under Lane's name and words, loaded as one chunk
// while the boot screen runs (main.js).
import { setupSettings } from '../../settings.js';
import { t } from './i18n.js';

export const { openSettings, warm, openProfile, promptName, deviceHint, mockNamed, onAccount } = await setupSettings({ game: 'lane', t });

// iOS Safari's bars under an open sheet: a strip at each edge inside every sheet, in the sky's and the road's colour under the
// dim (style.css .sheet-edge). Strips under a <dialog> do not retint the bars: these sit in its top layer with it, last,
// so they are what Safari reads at the edge (under them, the install steps' white bubble turned its bar light)
for (const d of document.querySelectorAll('dialog.sheet')) d.append(...['t', 'b'].map(s => Object.assign(document.createElement('i'), { className: `sheet-edge edge-${s}` })));
