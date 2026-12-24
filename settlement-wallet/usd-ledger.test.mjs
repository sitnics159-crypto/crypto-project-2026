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

test('Invalid USD amounts are rejected', () => {
  for (const amount of ['-100.00','1e5','12.345','NaN','Infinity']) {
    const html = render([{
      provider:'paypal', currency:'USD',
      amount, observed_at:new Date().toISOString()
    }]);
    assert.doesNotMatch(html, /Запись реестра:/);
  }
});

test('Future USD observations are rejected', () => {
  const html = render([{
    provider:'paypal', currency:'USD',
    amount:'250.00',
    observed_at:new Date(Date.now()+86400000).toISOString()
  }]);
  assert.doesNotMatch(html, /250\.00 USD/);
});

test('Duplicate USD records never multiply balance', () => {
  const row = {
    provider:'paypal', currency:'USD',
    amount:'175.00',
    observed_at:new Date().toISOString()
  };
  const html = render([row,row]);
  assert.equal((html.match(/175\.00 USD/g)||[]).length,1);
  assert.match(html,/Подтверждённый баланс отсутствует/);
});

test('Invalid USD observation dates are rejected', () => {
  for (const observed_at of [null,undefined,0,'','invalid','2026-01-01']) {
    const html = render([{
      provider:'paypal', currency:'USD',
      amount:'250.00', observed_at
    }]);
    assert.doesNotMatch(html,/250\.00 USD/);
  }
});

test('Stale USD records are explicitly marked', () => {
  const html = render([{
    provider:'paypal', currency:'USD',
    amount:'175.00',
    observed_at:new Date(Date.now()-172800000).toISOString()
  }]);
  assert.match(html,/Данные устарели/);
  assert.match(html,/Подтверждённый баланс отсутствует/);
});

test('Recent USD records remain unverified', () => {
  const html = render([{
    provider:'paypal', currency:'USD',
    amount:'175.00',
    observed_at:new Date().toISOString()
  }]);
  assert.doesNotMatch(html,/Данные устарели/);
  assert.match(html,/не подтверждено провайдером/);
});
