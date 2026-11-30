import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { en, ru, translateRuntime } from '../i18n.mjs';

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
assert.equal(translateRuntime('Выполнена', 'en'), 'Successful');
assert.equal(translateRuntime('Не выполнена', 'en'), 'Failed');
assert.equal(translateRuntime('Блок № 123', 'en'), 'Block # 123');
assert.equal(translateRuntime('Showing the first 2 of 5 events.', 'ru'), 'Показаны первые 2 из 5 событий.');


for (const [russian, english] of [
  [
    "Селектор 0xbea87062 (имя метода не расшифровано)",
    "Selector 0xbea87062 (method name not decoded)"
  ],
  [
    "Не указано в данных",
    "Not specified in data"
  ],
  [
    "Blockscout не вернул список событий переводов.",
    "Blockscout did not return a list of transfer events."
  ],
  [
    "Не рассчитано: decimals недоступен (исходное значение: 12345678901234567890)",
    "Not calculated: decimals unavailable (raw value: 12345678901234567890)"
  ],
  [
    "Метка Blockscout scam не показана; это не подтверждает безопасность адреса",
    "No Blockscout scam label is shown; this does not establish address safety"
  ],
  [
    "В поле суммы указан нулевой перевод ETH.",
    "The amount field shows a zero ETH transfer."
  ]
]) {
  assert.equal(translateRuntime(russian, 'en'), english);
  assert.equal(translateRuntime(english, 'ru'), russian);
}

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const moduleSource = await readFile(new URL('../i18n.mjs', import.meta.url), 'utf8');
const referenced = [...html.matchAll(/data-i18n="([^"]+)"/g)].map(match => match[1]);
for (const key of referenced) assert.ok(Object.hasOwn(en, key), `Missing translation for data-i18n="${key}"`);
assert.match(html, /id="locale-toggle"/);
const moduleHash = 'sha256-' + createHash('sha256').update(moduleSource).digest('base64');
assert.ok(html.includes(moduleHash), 'CSP and SRI must authorize the exact locale module bytes');
assert.doesNotMatch(html.match(/script-src ([^;]+)/)?.[1] ?? '', /'self'/);
assert.doesNotMatch(moduleSource, /innerHTML/);
console.log('RU/EN interface localization regression checks passed');

const { runInNewContext } = await import('node:vm');
const marketScript = html.match(/function renderMarketStatus\(\)\{[\s\S]*?\n\}\n/)[0];
const marketStatus = { textContent: '' };
const context = { marketStatus, document: { documentElement: { lang: 'ru' } }, lastMarketSuccessAt: new Date('2026-11-30T08:00:00Z'), marketState: {} };
for (const state of [
 {kind:'loading'}, {kind:'success',btcChartReady:true,ethChartReady:true,changesReady:true},
 {kind:'success',btcChartReady:false,ethChartReady:true,changesReady:false},
 {kind:'success',btcChartReady:true,ethChartReady:false,changesReady:false},
 {kind:'success',btcChartReady:false,ethChartReady:false,changesReady:false},
 {kind:'timeout'}, {kind:'rate-limit'}, {kind:'error'}
]) {
 context.marketState = state;
 context.document.documentElement.lang = 'ru';
 runInNewContext(marketScript+'renderMarketStatus();', context);
 const russian = marketStatus.textContent;
 assert.match(russian, /[А-Яа-яЁё]/);
 context.document.documentElement.lang = 'en';
 runInNewContext(marketScript+'renderMarketStatus();', context);
 assert.doesNotMatch(marketStatus.textContent, /[А-Яа-яЁё]/);
 assert.notEqual(marketStatus.textContent, russian);
 context.document.documentElement.lang = 'ru';
 runInNewContext(marketScript+'renderMarketStatus();', context);
 assert.equal(marketStatus.textContent, russian);
}
assert.match(html, /id="market-status"[^>]*translate="no"/);
const inlineScript = html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(html.includes('sha256-'+createHash('sha256').update(inlineScript).digest('base64')));
console.log('Market status RU/EN round-trip checks passed');

assert.match(html, /status\.textContent=statusOf\(tx\)\.label/);
const statusScript = html.match(/function statusOf\(tx\)\{[^\n]+/)[0];
for (const [tx, label, english] of [
  [{block_number:123,status:'ok'}, 'Выполнена', 'Successful'],
  [{block_number:123,status:'error'}, 'Не выполнена', 'Failed']
]) {
  const actual = runInNewContext(statusScript+';statusOf(tx).label', {tx});
  assert.equal(actual, label);
  assert.equal(translateRuntime(actual, 'en'), english);
  assert.equal(translateRuntime(english, 'ru'), label);
}
const compound = 'В поле суммы указан нулевой перевод ETH. Blockscout не вернул список событий переводов.';
const translated = 'The amount field shows a zero ETH transfer. Blockscout did not return a list of transfer events.';
assert.equal(translateRuntime(compound, 'en'), translated);
assert.equal(translateRuntime(translated, 'ru'), compound);
console.log('Compound localization and recent transaction status regression checks passed');
