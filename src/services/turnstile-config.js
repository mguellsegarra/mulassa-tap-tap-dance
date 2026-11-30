// Turnstile's `language` for each UI language (docs/i18n/research.md §1): lower case, and the ones it does not support
// (eu, gl, oc) get an explicit neighbour rather than `auto`, which follows the browser, not the game. `ca` stays as it
// always was (Cloudflare does not list it; changing what Catalan players see is not part of the i18n work).
export const TURNSTILE_LANG = {
  ca: 'ca', es: 'es', en: 'en', fr: 'fr', it: 'it', ro: 'ro', pt: 'pt-br', eu: 'es', gl: 'es', oc: 'fr', de: 'de',
  'zh-Hans': 'zh-cn', ja: 'ja', uk: 'uk', ru: 'ru', ko: 'ko',
};
export const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
