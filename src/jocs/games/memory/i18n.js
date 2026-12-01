// Catalan is the fallback. Load the player's selected language through Plassa.
import ca from './locales/ca.json' with { type: 'json' };
import { gameWords } from '#plassa/words.js';

export const { t, applyWords } = await gameWords(ca, import.meta.glob(['./locales/*.json', '!./locales/ca.json']));
