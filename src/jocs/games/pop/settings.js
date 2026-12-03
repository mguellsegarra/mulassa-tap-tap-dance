// ⚙ Configuració on Pop's home: the games' settings (src/jocs/settings.js) under Pop's name and words, loaded as one chunk
// while the boot screen runs (main.js).
import { setupSettings } from '../../settings.js';
import { t } from './i18n.js';

export const { openSettings, warm, openProfile, promptName, deviceHint, mockNamed, onAccount } = await setupSettings({ game: 'pop', t });
