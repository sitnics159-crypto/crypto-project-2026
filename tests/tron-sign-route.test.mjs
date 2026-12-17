import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNeonAccount } from '../server/neon-account.mjs';

const origin = 'https://crypto-project-2026.onrender.com';
const signPath = '/account/wallet/tron-sign.html';
const scriptPath = '/account/wallet/tron-sign-page.mjs';
const body = '<h1>Подпись владения TRON</h1>';
const headers = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer'
};
function handler(includePage = true) {
  const assets = new Map([[scriptPath, {body: 'export {};', headers: {'content-type': 'text/javascript'}}]]);
  if (includePage) assets.set(signPath, {body,headers});
  return createNeonAccount({origin, assets, proxy: () => assert.fail('Public signing document must not use auth'), loadSubscription: () => assert.fail('Public signing document must not query subscription')});
}

test('TRON signing document serves permitted wallet attribution tags', async () => {
  const account = handler();
  for (const suffix of ['', '?utm_source=tonkeeper', '?utm_source=tonkeeper&utm_medium=wallet', '?utm_source=Keeper%20Wallet#test-fragment']) {
    const response = await account(new Request(origin + signPath + suffix));
    assert.equal(response.status, 200, suffix);
    assert.equal(await response.text(), body);
    for (const [key,value] of Object.entries(headers)) assert.equal(response.headers.get(key),value);
  }
});

test('duplicate, unknown, malformed and oversized tags remain rejected', async () => {
  const account = handler();
  for (const suffix of ['?utm_source=tonkeeper&utm_source=other','?redirect=https://example.com','?utm_source=%3Cscript%3E','?utm_source='+'x'.repeat(129)]) {
    const response = await account(new Request(origin + signPath + suffix));
    assert.equal(response.status,404,suffix);
  }
});

test('attribution exception does not expose absent assets or apply to other paths or methods', async () => {
  assert.equal((await handler(false)(new Request(origin + signPath + '?utm_source=tonkeeper'))).status,404);
  const account = handler();
  for (const path of [scriptPath, '/api/auth/get-session','/api/account/tron/handoff','/api/account/finance','/account/wallet/other.html']) {
    assert.equal((await account(new Request(origin + path + '?utm_source=tonkeeper'))).status,404,path);
  }
  assert.equal((await account(new Request(origin + signPath + '?utm_source=tonkeeper',{method:'POST'}))).status,404);
});
