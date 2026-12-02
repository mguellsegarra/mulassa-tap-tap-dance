// This game's own words (packages/plassa/src/words.js). Provisional Catalan: the final copy and its translations are Codex's.
import ca from './locales/ca.json' with { type: 'json' };
import { gameWords } from '#plassa/words.js';

export const { t, applyWords } = await gameWords(ca, import.meta.glob(['./locales/*.json', '!./locales/ca.json']));
