import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPersonalWalletPage} from './page.mjs';

const render = rows => renderPersonalWalletPage(
  null, false, '', [], null,
  {hideTon:true, fiatLedgerRows:rows}
);

test('USD ledger unavailable is not empty', () => {
  const html = render(null);
  assert.match(html, /Реестр временно недоступен/);
  assert.doesNotMatch(html, /нет записей USD/);
});

test('Empty USD ledger is not a confirmed zero balance', () => {
  const html = render([]);
  assert.match(html, /нет записей USD/);
  assert.match(html, /Подтверждённый баланс отсутствует/);
});

test('USD ledger records remain unverified', () => {
  const html = render([{
    provider:'paypal',
    currency:'USD',
    amount:'175.00',
    observed_at:'2026-12-23T12:00:00.000Z'
  }]);
  assert.match(html, /175\.00 USD/);
  assert.match(html, /не подтверждено провайдером/);
  assert.match(html, /Подтверждённый баланс отсутствует/);
});

test('Foreign currency and sandbox providers are excluded', () => {
  const html = render([
    {provider:'paypal',currency:'EUR',amount:'999.99',observed_at:'2026-12-23T12:00:00Z'},
    {provider:'sandbox',currency:'USD',amount:'888.88',observed_at:'2026-12-23T12:00:00Z'}
  ]);
  assert.doesNotMatch(html, /999\.99|888\.88/);
});
