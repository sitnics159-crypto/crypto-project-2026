import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdWalletWriter } from './usd-wallet-writer.mjs';

const owner = '00000000-0000-4000-8000-000000000001';
const settled = Object.freeze({
  verified: true, environment: 'live', currency: 'USD', status: 'settled',
  providerKey: 'fixture_provider', eventRef: 'event1', externalAccountRef: 'account1',
  externalTransactionRef: 'transaction1', evidenceRef: 'evidence1', direction: 'credit',
  amountCents: 1000, occurredAt: '2025-01-01T00:00:00.000Z'
});
const balance = { balanceVerified: true, availableCents: 900, observedAt: '2025-01-01T00:00:01.000Z' };

function fixture(event = settled, { missingOwner = false, failAt = '', failCode = '23505' } = {}) {
  const calls = [];
  let releases = 0;
  const pool = { connect: async () => ({
    query: async (sql, values = []) => {
      calls.push({ sql, values });
      if (failAt && sql.includes(failAt)) throw Object.assign(new Error('fixture failure'), { code: failCode });
      return { rowCount: sql.startsWith('SELECT') && missingOwner ? 0 : 1 };
    },
    release: () => { releases++; }
  }) };
  const write = createUsdWalletWriter({ pool, providerKey: 'fixture_provider', verifyProviderEvent: async () => event });
  return { write, calls, releases: () => releases };
}
test('records only transaction evidence without inferring a balance', async () => {
  const f = fixture();
  assert.deepEqual(await f.write(owner, {}), { recorded: true, balanceRecorded: false });
  assert.equal(f.calls.length, 5);
  assert.equal(f.calls.at(-1).sql, 'COMMIT');
  assert.deepEqual(f.calls[1].values, [owner, 'fixture_provider', 'account1']);
  assert.equal(f.calls.some(c => c.sql.includes('usd_wallet.balances')), false);
  assert.equal(f.releases(), 1);
});
test('records independently verified balance, not payment amount', async () => {
  const f = fixture({ ...settled, ...balance });
  assert.deepEqual(await f.write(owner, {}), { recorded: true, balanceRecorded: true });
  assert.equal(f.calls.find(c => c.sql.includes('usd_wallet.balances')).values.at(-1), 900);
});
test('rejects sandbox, unverified, wrong provider and invalid evidence before database access', async () => {
  for (const overrides of [
    { environment: 'sandbox' }, { verified: false }, { providerKey: 'other' },
    { externalTransactionRef: '' }, { amountCents: 1.5 }, { occurredAt: '2025-02-31T00:00:00.000Z' }
  ]) {
    const f = fixture({ ...settled, ...overrides });
    await assert.rejects(f.write(owner, {}), /USD_EVENT_REJECTED/);
    assert.equal(f.calls.length, 0);
  }
});
test('rejects unverified balance and mismatched time', async () => {
  for (const overrides of [{ ...balance, balanceVerified: false }, { ...balance, observedAt: '2024-01-01T00:00:00.000Z' }]) {
    const f = fixture({ ...settled, ...overrides });
    await assert.rejects(f.write(owner, {}), /USD_BALANCE_EVIDENCE_REQUIRED/);
    assert.equal(f.calls.length, 0);
  }
});
test('rejects missing authorization and rolls back', async () => {
  const f = fixture(settled, { missingOwner: true });
  await assert.rejects(f.write(owner, {}), /USD_ACCOUNT_NOT_AUTHORIZED/);
  assert.equal(f.calls.at(-1).sql, 'ROLLBACK');
  assert.equal(f.calls.some(c => c.sql.startsWith('INSERT')), false);
  assert.equal(f.releases(), 1);
});
test('rolls back duplicate event and duplicate external transaction', async () => {
  for (const failAt of ['INSERT INTO usd_wallet.payment_events', 'INSERT INTO usd_wallet.transactions']) {
    const f = fixture(settled, { failAt });
    await assert.rejects(f.write(owner, {}), /USD_REPLAY_OR_CONFLICT/);
    assert.equal(f.calls.at(-1).sql, 'ROLLBACK');
    assert.equal(f.calls.some(c => c.sql === 'COMMIT'), false);
  }
});
test('rolls back transaction on balance insert error', async () => {
  const f = fixture({ ...settled, ...balance }, { failAt: 'INSERT INTO usd_wallet.balances', failCode: '42501' });
  await assert.rejects(f.write(owner, {}), /USD_RECORD_FAILED/);
  assert.equal(f.calls.at(-1).sql, 'ROLLBACK');
});
test('unconfigured verifier and writer cannot write', async () => {
  await assert.rejects(createUsdWalletWriter()(owner, {}), /USD_WRITER_NOT_CONFIGURED/);
  const pool = { connect: () => { throw new Error('must not connect'); } };
  await assert.rejects(createUsdWalletWriter({ pool, providerKey: 'fixture_provider' })(owner, {}), /USD_PROVIDER_NOT_AUTHORIZED/);
});
