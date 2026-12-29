import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { createUsdWalletWriter } from './usd-wallet-writer.mjs';

test('atomic USD observations on disposable PostgreSQL', async () => {
  assert.equal(process.env.USD_WRITER_DISPOSABLE_CI, 'yes');
  const config = { host: '127.0.0.1', port: 5432, database: 'usd_writer_ci' };
  const admin = new pg.Pool({ ...config, user: 'postgres', password: 'disposable_ci_only' });
  let writer;
  try {
    await admin.query('CREATE SCHEMA commercial; CREATE TABLE commercial.users (id uuid PRIMARY KEY)');
    await admin.query(readFileSync(new URL('../commercial/usd-wallet-schema-v1.sql', import.meta.url), 'utf8'));
    const owner = '00000000-0000-4000-8000-000000000001';
    const stranger = '00000000-0000-4000-8000-000000000002';
    await admin.query('INSERT INTO commercial.users(id) VALUES ($1),($2)', [owner,stranger]);
    await admin.query("INSERT INTO usd_wallet.providers(provider_key,display_name) VALUES ('fixture_provider','CI fixture only')");
    await admin.query("INSERT INTO usd_wallet.accounts(user_id,provider_key,external_account_ref) VALUES ($1,'fixture_provider','account1')", [owner]);
    await admin.query("CREATE ROLE usd_writer_ci_only LOGIN PASSWORD 'disposable_ci_writer'; GRANT USAGE ON SCHEMA usd_wallet TO usd_writer_ci_only; GRANT SELECT ON usd_wallet.accounts TO usd_writer_ci_only; GRANT INSERT ON usd_wallet.payment_events,usd_wallet.transactions,usd_wallet.balances TO usd_writer_ci_only");
    writer = new pg.Pool({ ...config, user: 'usd_writer_ci_only', password: 'disposable_ci_writer' });
    const event = {
      verified: true, environment: 'live', currency: 'USD', status: 'settled',
      providerKey: 'fixture_provider', eventRef: 'event1', externalAccountRef: 'account1',
      evidenceRef: 'fixture-evidence', externalTransactionRef: 'transaction1', direction: 'credit',
      occurredAt: '2025-01-01T00:00:00.000Z', amountCents: 1000, balanceVerified: true,
      availableCents: 900, observedAt: '2025-01-01T00:00:01.000Z'
    };
    // Synthetic CI fixtures only, never a provider adapter or production verifier.
    const ingest = raw => createUsdWalletWriter({ pool: writer, providerKey: 'fixture_provider', verifyProviderEvent: async () => raw });
    await assert.rejects(ingest(event)(stranger, {}), /USD_ACCOUNT_NOT_AUTHORIZED/);
    assert.deepEqual(await ingest(event)(owner, {}), { recorded: true, balanceRecorded: true });
    await assert.rejects(ingest(event)(owner, {}), /USD_REPLAY_OR_CONFLICT/);
    await assert.rejects(ingest({ ...event, eventRef: 'event2' })(owner, {}), /USD_REPLAY_OR_CONFLICT/);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM usd_wallet.payment_events')).rows[0].n,1);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM usd_wallet.transactions')).rows[0].n,1);
    assert.equal((await admin.query('SELECT available_cents::int AS n FROM usd_wallet.balances')).rows[0].n,900);
    await assert.rejects(writer.query('UPDATE usd_wallet.balances SET available_cents=10000'), /permission denied/);
    await assert.rejects(writer.query('DELETE FROM usd_wallet.transactions'), /permission denied/);
    await admin.query('REVOKE INSERT ON usd_wallet.balances FROM usd_writer_ci_only');
    await assert.rejects(ingest({ ...event, eventRef: 'event3', externalTransactionRef: 'transaction3' })(owner, {}), /USD_RECORD_FAILED/);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM usd_wallet.payment_events')).rows[0].n,1);
    assert.equal((await admin.query('SELECT count(*)::int AS n FROM usd_wallet.transactions')).rows[0].n,1);
  } finally {
    if (writer) await writer.end();
    await admin.end();
  }
});
