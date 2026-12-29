import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdProviderRegistry } from './usd-provider-registry.mjs';

test('USD providers remain disabled without authorized access', () => {
  const registry = createUsdProviderRegistry();
  const rows = registry.getStatus();

  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map(x => x.provider), ['paypal','google_wallet','visa','mastercard']);

  for (const row of rows) {
    assert.equal(row.enabled, false);
    assert.equal(row.providerVerified, false);
    assert.equal(row.contributesToBalance, false);
    assert.equal(row.currency, 'USD');
    assert.equal('amount' in row, false);
  }
});

test('Provider status cannot be modified', () => {
  const registry = createUsdProviderRegistry();
  assert.ok(Object.isFrozen(registry));
  assert.ok(registry.getStatus().every(Object.isFrozen));
});
