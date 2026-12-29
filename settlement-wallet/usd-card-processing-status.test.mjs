import test from 'node:test';
import assert from 'node:assert/strict';
import { usdCardProcessingStatus } from './usd-card-processing-status.mjs';
import { checkUsdCardAction } from './personal-usd-card-ui.mjs';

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
