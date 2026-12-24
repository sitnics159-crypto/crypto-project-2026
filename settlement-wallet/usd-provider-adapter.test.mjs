import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdProviderAdapter } from './usd-provider-adapter.mjs';

const valid = () => ({
  currency: 'USD',
  amount: '175.00',
  observed_at: new Date().toISOString()
});

const adapter = row => createUsdProviderAdapter({
  provider: 'paypal',
  readBalance: async () => row
});

test('Valid USD observation remains unverified', async () => {
  const result = await adapter(valid()).getBalance();
  assert.equal(result.amount, '175.00');
  assert.equal(result.providerVerified, false);
  assert.equal(result.contributesToBalance, false);
});

test('Unsupported provider rejected', () => {
  assert.throws(() => createUsdProviderAdapter({
    provider: 'unknown',
    readBalance: async () => valid()
  }));
});

test('Foreign currency rejected', async () => {
  await assert.rejects(adapter({
    ...valid(), currency: 'EUR'
  }).getBalance());
});

test('Invalid amounts rejected', async () => {
  for (const amount of ['-1','NaN','1e5','12.345',null]) {
    await assert.rejects(adapter({
      ...valid(), amount
    }).getBalance());
  }
});

test('Future observations rejected', async () => {
  await assert.rejects(adapter({
    ...valid(),
    observed_at: new Date(Date.now()+86400000).toISOString()
  }).getBalance());
});

test('Stale observations marked', async () => {
  const result = await adapter({
    ...valid(),
    observed_at: new Date(Date.now()-172800000).toISOString()
  }).getBalance();
  assert.equal(result.stale, true);
  assert.equal(result.contributesToBalance, false);
});

test('Provider errors do not expose secrets', async () => {
  const a = createUsdProviderAdapter({
    provider: 'paypal',
    readBalance: async () => {
      throw new Error('private-token');
    }
  });
  await assert.rejects(a.getBalance(), {
    message: 'USD provider balance unavailable'
  });
});

test('Adapter exposes no payment operations', () => {
  const a = adapter(valid());
  assert.equal(a.mode, 'read-only');
  assert.deepEqual(Object.keys(a).sort(),
    ['getBalance','mode','provider']);
  assert.equal(Object.isFrozen(a), true);
});
