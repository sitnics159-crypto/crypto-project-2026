import { randomUUID } from 'node:crypto';

export async function verifyCommercialPersistence({ url = process.env.DATABASE_URL, load = () => import('pg'), localTest = false } = {}) {
  if (!url) return 'not_configured';
  let pool, client;
  const id = randomUUID();
  try {
    const parsed = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) return 'invalid_configuration';
    if (localTest && url !== 'postgres://test:test@127.0.0.1:5432/checkout_test') return 'invalid_configuration';
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat']) parsed.searchParams.delete(key);
    const { Pool } = await load();
    const options = { connectionString: parsed.toString(), ssl: localTest ? false : { rejectUnauthorized: true }, max: 1, connectionTimeoutMillis: 5000, query_timeout: 10000, statement_timeout: 8000 };
    pool = new Pool(options);
    pool.on('error', () => {});
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(20261203, 1)');
    await client.query('CREATE SCHEMA IF NOT EXISTS commercial_probe');
    await client.query(`CREATE TABLE IF NOT EXISTS commercial_probe.financial_records (
      id uuid PRIMARY KEY, amount_minor bigint NOT NULL CHECK (amount_minor > 0),
      currency text NOT NULL CHECK (currency = 'USD'), test_only boolean NOT NULL CHECK (test_only),
      created_at timestamptz NOT NULL DEFAULT now())`);
    await client.query(`CREATE TABLE IF NOT EXISTS commercial_probe.recovery_records (
      id uuid PRIMARY KEY, amount_minor bigint NOT NULL CHECK (amount_minor > 0),
      currency text NOT NULL CHECK (currency = 'USD'), test_only boolean NOT NULL CHECK (test_only))`);
    await client.query("INSERT INTO commercial_probe.financial_records VALUES ($1, 1234, 'USD', true, now())", [id]);
    await client.query('INSERT INTO commercial_probe.recovery_records SELECT id, amount_minor, currency, test_only FROM commercial_probe.financial_records WHERE id=$1', [id]);
    const duplicate = await client.query("INSERT INTO commercial_probe.financial_records VALUES ($1, 1234, 'USD', true, now()) ON CONFLICT DO NOTHING", [id]);
    if (duplicate.rowCount !== 0) throw new Error('duplicate');
    await client.query('COMMIT');
    client.release(); client = undefined;
    await pool.end(); pool = undefined;
    pool = new Pool(options);
    pool.on('error', () => {});
    client = await pool.connect();
    const stored = await client.query('SELECT amount_minor, currency, test_only FROM commercial_probe.financial_records WHERE id=$1', [id]);
    if (stored.rows[0]?.amount_minor !== '1234' || stored.rows[0]?.currency !== 'USD' || stored.rows[0]?.test_only !== true) throw new Error('persistence');
    await client.query('BEGIN');
    await client.query('DELETE FROM commercial_probe.financial_records WHERE id=$1', [id]);
    await client.query('INSERT INTO commercial_probe.financial_records (id,amount_minor,currency,test_only) SELECT id,amount_minor,currency,test_only FROM commercial_probe.recovery_records WHERE id=$1', [id]);
    const restored = await client.query('SELECT amount_minor,currency,test_only FROM commercial_probe.financial_records WHERE id=$1', [id]);
    if (JSON.stringify(restored.rows) !== JSON.stringify(stored.rows)) throw new Error('recovery');
    await client.query('COMMIT');
    await client.query('BEGIN');
    await client.query('DELETE FROM commercial_probe.financial_records WHERE id=$1', [id]);
    await client.query('DELETE FROM commercial_probe.recovery_records WHERE id=$1', [id]);
    await client.query('COMMIT');
    return 'ready';
  } catch {
    if (client) await client.query('ROLLBACK').catch(() => {});
    return 'unavailable';
  } finally {
    if (client) client.release();
    if (pool) await pool.end().catch(() => {});
  }
}
