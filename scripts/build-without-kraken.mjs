import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Script } from 'node:vm';

const [input, output, ...extra] = process.argv.slice(2);
if (!input || !output || extra.length || resolve(input) === resolve(output)) {
  throw new Error('Usage: node scripts/build-without-kraken.mjs <source HTML> <new output HTML>');
}

let html = readFileSync(input, 'utf8');
function replaceOnce(pattern, replacement) {
  if ([...html.matchAll(new RegExp(pattern.source, 'g'))].length !== 1) {
    throw new Error(`Unexpected source layout: ${pattern}`);
  }
  html = html.replace(pattern, replacement);
}

replaceOnce(/<section class="panel market-panel"[\s\S]*?<\/section>\s*/, '');
replaceOnce(/ https:\/\/api\.kraken\.com(?=[\s;])/, '');
replaceOnce(/let latestEthUsdPrice=null,lastTransactionFeeWei=null;[\s\S]*?(?=function tokenEventAmount)/, '');
replaceOnce(/lastTransactionFeeWei=fee;put\('#r-fee',fee===null\?'Не удалось определить':formatFeeDisplay\(fee\)\);/, "put('#r-fee',fee===null?'Не удалось определить':weiToEth(fee,18));");
replaceOnce(/const MARKET_API=[\s\S]*?marketRefresh\.addEventListener\('click',loadMarketSnapshot\);loadMarketSnapshot\(\);(?=restoreShareableLookup\(\);)/, '');

const ruNotice = ' Котировки загружаются из Kraken отдельными запросами без поискового хеша или адреса.';
const enNotice = ' Market quotes are fetched separately from Kraken without the lookup hash or address.';
replaceOnce(/ Котировки загружаются из Kraken отдельными запросами без поискового хеша или адреса\./, '');

const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
if (!script || /kraken|latestEthUsdPrice|formatFeeDisplay|market-refresh/i.test(html)) {
  throw new Error('The generated HTML still has market dependencies or is missing its script.');
}
new Script(script);
// HTML parses source line endings as LF before applying the inline CSP hash.
const hash = createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64');
replaceOnce(/script-src 'sha256-[^']+'/, `script-src 'sha256-${hash}'`);
const localeTag = /src="\.\/i18n\.mjs" integrity="sha256-([^"]+)"/;
const localeMatch = html.match(localeTag);
if (localeMatch) {
  const localeInput = join(dirname(resolve(input)), 'i18n.mjs');
  const localeOutput = join(dirname(resolve(output)), 'i18n.mjs');
  if (existsSync(output) || existsSync(localeOutput)) throw new Error('The candidate files must not already exist.');
  const originalLocale = readFileSync(localeInput, 'utf8');
  if (!originalLocale.includes(ruNotice) || !originalLocale.includes(enNotice)) {
    throw new Error('Unexpected localized market notices.');
  }
  const locale = originalLocale.replace(ruNotice, '').replace(enNotice, '')
    .replace(/\b(?:marketIntro|krakenApi):"[^"]*"\s*,\s*/g, '');
  if (/kraken/i.test(locale)) throw new Error('The generated translations still reference the market provider.');
  const localeHash = createHash('sha256').update(locale).digest('base64');
  const oldPolicyHash = `'sha256-${localeMatch[1]}'`;
  if (!html.includes(oldPolicyHash)) throw new Error('The locale integrity hash is absent from the script policy.');
  html = html.replace(oldPolicyHash, `'sha256-${localeHash}'`);
  replaceOnce(localeTag, `src="./i18n.mjs" integrity="sha256-${localeHash}"`);
  writeFileSync(localeOutput, locale, { flag: 'wx' });
}
writeFileSync(output, html, { flag: 'wx' });
