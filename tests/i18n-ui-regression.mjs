import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { en, ru } from '../i18n.mjs';

assert.deepEqual(Object.keys(en).sort(), Object.keys(ru).sort(), 'RU and EN dictionaries must have identical keys');
for (const [locale, dictionary] of Object.entries({ en, ru })) {
  for (const [key, value] of Object.entries(dictionary)) {
    assert.equal(typeof value, 'string', `${locale}.${key} must be text`);
    assert.ok(value.trim().length > 0, `${locale}.${key} must not be empty`);
  }
}
assert.equal(en.txButton, 'Check transaction');
assert.equal(ru.txButton, 'Проверить транзакцию');
assert.equal(en.security.includes('wallet'), true);
assert.equal(ru.security.includes('кошелёк'), true);

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const moduleSource = await readFile(new URL('../i18n.mjs', import.meta.url), 'utf8');
const referenced = [...html.matchAll(/data-i18n="([^"]+)"/g)].map(match => match[1]);
for (const key of referenced) assert.ok(Object.hasOwn(en, key), `Missing translation for data-i18n="${key}"`);
assert.match(html, /id="locale-toggle"/);
assert.match(html, /src="\.\/i18n\.mjs" integrity="sha256-/);
const moduleHash = 'sha256-' + createHash('sha256').update(moduleSource).digest('base64');
assert.match(html, new RegExp(moduleHash.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\assert.match(html, /script-src 'self'/);')));
assert.doesNotMatch(html.match(/script-src ([^;]+)/)?.[1] ?? '', /'self'/);
assert.doesNotMatch(moduleSource, /innerHTML/);
console.log('RU/EN interface localization regression checks passed');
