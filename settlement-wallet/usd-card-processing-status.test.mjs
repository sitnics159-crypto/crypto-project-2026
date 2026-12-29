import test from 'node:test';
import assert from 'node:assert/strict';
import { usdCardProcessingStatus } from './usd-card-processing-status.mjs';
import { checkUsdCardAction, bindUsdCardControls } from './personal-usd-card-ui.mjs';

test('card status is explicitly unavailable and contains no invented bank details', () => {
  const result = usdCardProcessingStatus();
  assert.equal(result.providerAuthorized, false);
  assert.equal(result.paymentExecutionEnabled, false);
  assert.deepEqual(result.bankDetails, { status: 'not_provided' });
  assert.equal(result.cardFunding.status, 'not_authorized');
  assert.equal(result.cardPayout.status, 'not_authorized');
});
test('all three controls query only the owner-scoped read-only API', async () => {
  const expected = [
    ['usd-bank-details-check', /не предоставлены/],
    ['usd-card-deposit-check', /Средства не списаны/],
    ['usd-card-payout-check', /Перевод не создан/]
  ];
  for (const [id, message] of expected) {
    const result = await checkUsdCardAction(id, async (url, options) => {
      assert.equal(url, '/api/account/wallet/personal-usd');
      assert.equal(options.method, 'GET');
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.body, undefined);
      return Response.json({ currency: 'USD', cardProcessing: usdCardProcessingStatus() });
    });
    assert.match(result, message);
  }
});
test('expired login and bad response never indicate payment success', async () => {
  assert.match(await checkUsdCardAction('usd-card-deposit-check', async () => new Response('', { status: 401 })), /Войдите/);
  assert.match(await checkUsdCardAction('usd-card-payout-check', async () => Response.json({ currency: 'USD', cardProcessing: {paymentExecutionEnabled:true} })), /не подтверждена/);
  assert.match(await checkUsdCardAction('usd-card-payout-check', async () => { throw Error('offline'); }), /Не удалось связаться/);
  await assert.rejects(checkUsdCardAction('__proto__', async () => { throw Error('unexpected'); }), /Unknown USD action/);
});

test('hanging API stops waiting and aborts the request', async () => {
  let signal;
  const result = await checkUsdCardAction('usd-card-deposit-check', async (_url, options) => {
    signal = options.signal;
    return new Promise(() => {});
  }, 10);
  assert.match(result, /не ответил вовремя/);
  assert.equal(signal.aborted, true);
});
test('hanging JSON body also stops waiting', async () => {
  const result = await checkUsdCardAction('usd-bank-details-check', async () => ({
    ok: true, json: () => new Promise(() => {})
  }), 10);
  assert.match(result, /не ответил вовремя/);
});
test('three actual click handlers restore controls after an unavailable API', async () => {
  const ids = ['usd-bank-details-check', 'usd-card-deposit-check', 'usd-card-payout-check'];
  const status = { textContent: '' };
  const buttons = ids.map(id => ({ id, disabled: false, addEventListener(event, cb) {
    assert.equal(event, 'click'); this.click = cb;
  }}));
  const doc = { getElementById: id => id === 'usd-card-finance-status' ? status : buttons.find(b => b.id === id) };
  bindUsdCardControls(doc, id => checkUsdCardAction(id, async () => new Promise(() => {}), 10));
  for (const button of buttons) {
    const pending = button.click();
    assert.ok(buttons.every(b => b.disabled));
    await pending;
    assert.match(status.textContent, /не ответил вовремя/);
    assert.ok(buttons.every(b => !b.disabled));
  }
});

import { renderPersonalWalletPage } from './page.mjs';

test('Wallet2027 restores visible card details without accepting card data', () => {
  const html = renderPersonalWalletPage(null, false, '', [], null, { hideTon: true });
  const fieldset = html.match(/<fieldset disabled aria-describedby="usd-card-entry-note"[^>]*>([\s\S]*?)<\/fieldset>/);
  assert.ok(fieldset);
  for (const field of ['number', 'month', 'year', 'cvv']) {
    const input = fieldset[1].match(new RegExp('<input id="usd-card-' + field + '-preview"[^>]*>'));
    assert.ok(input, field);
    assert.match(input[0], /\bdisabled\b/);
    assert.doesNotMatch(input[0], /\bname=|\bvalue=/);
  }
  assert.doesNotMatch(fieldset[1], /<form\b/);
  assert.match(html, /id="usd-qr-deposit" disabled/);
  assert.match(html, /id="usd-card-deposit-check"/);
  assert.match(html, /id="usd-card-payout-check"/);
});
