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
test('personal page shows pending USD and preserves saved TON proof', () => {
  const html = renderPersonalWalletPage(null, false, '', [], {verified:true,persisted:true}, {hideTon:true});
  assert.match(html, /PayPal Personal/);
  assert.match(html, /Ожидает разрешения API/);
  assert.match(html, /Последняя синхронизация с провайдером: —/);
  assert.match(html, /id="personal-amount-USD">—/);
  assert.match(html, /Владение TON подтверждено. Подтверждение сохранено/);
});
