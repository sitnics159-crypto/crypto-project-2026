import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url);
const hash = value => createHash('sha256').update(value).digest('base64');
const crlf = value => value.replace(/\r?\n/g, '\r\n');

test('market-free preview keeps localization and Sepolia lookup on a Windows-style checkout', async t => {
  const scratch = await mkdtemp(join(tmpdir(), 'crypto-reserve-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const output = join(scratch, 'preview');
  const input = join(scratch, 'index.html');
  await mkdir(output);
  for (const file of ['index.html', 'i18n.mjs']) {
    await writeFile(join(scratch, file), crlf(await readFile(new URL(file, root), 'utf8')));
  }
  execFileSync(process.execPath, [
    fileURLToPath(new URL('scripts/build-without-kraken.mjs', root)), input, join(output, 'index.html')
  ]);
  await copyFile(new URL('token-balances.mjs', root), join(output, 'token-balances.mjs'));
  const html = await readFile(join(output, 'index.html'), 'utf8');
  const locale = await readFile(join(output, 'i18n.mjs'));
  const inline = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(inline);
  assert.ok(html.includes("'sha256-" + hash(inline.replace(/\r\n?/g, '\n')) + "'"));
  assert.ok(html.includes("'sha256-" + hash(locale) + "'"));
  assert.ok(html.includes('src="./i18n.mjs" integrity="sha256-' + hash(locale) + '"'));
  assert.doesNotMatch(html, /kraken/i);
  assert.doesNotMatch(locale.toString(), /kraken/i);

  const files = new Map([
    ['/', ['index.html', 'text/html']],
    ['/i18n.mjs', ['i18n.mjs', 'text/javascript']],
    ['/token-balances.mjs', ['token-balances.mjs', 'text/javascript']]
  ]);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const requests = [];
  const errors = [];
  page.on('request', request => requests.push(new URL(request.url()).hostname));
  page.on('pageerror', error => errors.push(error.message));
  const preview = 'http://127.0.0.1:4173';
  await page.route(preview + '/**', route => {
    const asset = files.get(new URL(route.request().url()).pathname);
    if (!asset) return route.fulfill({ status: 404 });
    return route.fulfill({ path: join(output, asset[0]), contentType: asset[1] + '; charset=utf-8' });
  });
  const tx = '0x' + 'b'.repeat(64);
  const txUrl = 'https://crypto-project-2026.onrender.com/api/sepolia/transactions/' + tx;
  await page.route(txUrl, route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { hash: tx, status: 'ok', value: '0', fee: { value: '1000000000000000' }, block_number: 123 }
  }));
  await page.goto(preview + '/?tx=' + tx);
  await page.locator('#result').waitFor({ timeout: 5000 });
  assert.match(await page.locator('#r-fee').innerText(), / ETH$/);
  assert.equal(await page.locator('#market-title').count(), 0);
  await page.locator('#locale-toggle').click();
  await page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 5000 });
  assert.doesNotMatch(await page.locator('[data-i18n=searchData]').innerText(), /kraken/i);
  assert.ok((await page.getByRole('link', { name: /Аккаунт и подписка/ }).getAttribute('href')).endsWith('/account'));
  assert.deepEqual([...new Set(requests)].sort(), ['127.0.0.1', 'crypto-project-2026.onrender.com']);
  assert.deepEqual(errors, []);
});
