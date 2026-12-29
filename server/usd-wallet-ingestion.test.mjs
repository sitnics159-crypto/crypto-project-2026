import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdWalletIngestion } from './usd-wallet-ingestion.mjs';

test('Rejects unauthorized provider', async () => {
  const ingest = createUsdWalletIngestion();
  await assert.rejects(
    ingest({}),
    /USD_PROVIDER_NOT_AUTHORIZED/
  );
});

test('Rejects sandbox payments', async () => {
  const ingest = createUsdWalletIngestion({
    verifyProviderEvent: async () => ({
      verified: true,
      environment: 'sandbox',
      currency: 'USD',
      status: 'settled',
      amountCents: 1000
    })
  });

  await assert.rejects(
    ingest({}),
    /USD_EVENT_REJECTED/
  );
});

test('Rejects unverified payments', async () => {
  const ingest = createUsdWalletIngestion({
    verifyProviderEvent: async () => ({
      verified: false
    })
  });

  await assert.rejects(
    ingest({}),
    /USD_EVENT_REJECTED/
  );
});
