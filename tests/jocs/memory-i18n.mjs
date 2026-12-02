// Every released language has every word of Memory, with the same placeholders and the same bold.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS } from '#plassa/locale.js';

const read = code => JSON.parse(readFileSync(new URL(`../../src/jocs/games/memory/locales/${code}.json`, import.meta.url), 'utf8'));
const marks = text => (text.match(/\{\w+\}|<\/?b>/g) ?? []).sort().join();
const forms = word => (typeof word === 'string' ? [word] : Object.values(word)); // a plural word: each form on its own
const ca = read('ca');
for (const code of LANGS) {
  const words = read(code);
  assert.deepEqual(Object.keys(words).sort(), Object.keys(ca).sort(), code);
  for (const key of Object.keys(ca)) for (const form of forms(words[key])) assert.equal(marks(form), marks(forms(ca[key])[0]), `${code} ${key}`);
}
const html = readFileSync(new URL('../../jocs/memory/index.html', import.meta.url), 'utf8');
for (const [, key] of html.matchAll(/data-t(?:-aria)?="([^"]+)"/g)) assert.ok(key in ca, key);

// Occitan (oc) has no Intl.PluralRules data in Node/browsers: Plassa words.js must fall back to French rules (0 and 1 -> one, 2 -> other).
globalThis.localStorage = { getItem: k => (k === 'ui-language-v1' ? 'oc' : null), setItem() {}, removeItem() {} };
globalThis.location = { search: '' };
globalThis.document = { documentElement: { lang: 'ca' }, querySelectorAll: () => [], title: '' };
const { gameWords } = await import('#plassa/words.js');
const oc = read('oc');
const { t: tOc } = await gameWords(ca, { './locales/oc.json': async () => ({ default: oc }) });
assert.equal(tOc('moves.count', { n: 0, count: 0 }), oc['moves.count'].one.replace('{n}', '0'));
assert.equal(tOc('moves.count', { n: 1, count: 1 }), oc['moves.count'].one.replace('{n}', '1'));
assert.equal(tOc('moves.count', { n: 2, count: 2 }), oc['moves.count'].other.replace('{n}', '2'));
console.log(`memory-i18n: ok (${LANGS.length} languages, oc plurals ok)`);
