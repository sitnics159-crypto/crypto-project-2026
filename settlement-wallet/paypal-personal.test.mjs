import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersonalPayPalView} from './paypal-personal.mjs';
import {renderPersonalWalletPage} from './page.mjs';

test('unapproved PayPal connection never invents a balance', () => {
  const view = createPersonalPayPalView();
  assert.equal(view.currency, 'USD');
  assert.equal(view.accountType, 'personal');
  assert.equal(view.balanceMinor, null);
  assert.equal(view.observedAt, null);
  assert.equal(view.live, false);
  assert.equal(view.readOnly, true);
  assert.equal(view.transfersEnabled, false);
});
test('standalone page shows independent pending USD and preserves saved TON proof', () => {
  const html = renderPersonalWalletPage(null, false, '', [], {verified:true,persisted:true}, {hideTon:true});
  assert.doesNotMatch(html, /PayPal Personal|Kraken|Volet|Paynet/i);
  assert.match(html, /Собственный USD · CryptoS Wallet2027/);
  assert.match(html, /Подтверждённый денежный баланс: неизвестен/);
  assert.match(html, /id="personal-amount-USD">—/);
  assert.match(html, /Владение TON подтверждено. Подтверждение сохранено/);
});
