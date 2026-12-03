export async function probeCommercialDatabase({ url = process.env.DATABASE_URL, load = () => import('pg') } = {}) {
  if (!url) return 'not_configured';
  let pool;
  try {
    const parsed = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) return 'invalid_configuration';
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat']) parsed.searchParams.delete(key);
    const { Pool } = await load();
    pool = new Pool({ connectionString: parsed.toString(), ssl: { rejectUnauthorized: true }, max: 1, connectionTimeoutMillis: 5000, query_timeout: 5000, statement_timeout: 5000 });
    pool.on('error', () => {});
    const result = await pool.query('SELECT 1 AS ready');
    return result.rows[0]?.ready === 1 ? 'ready' : 'unavailable';
  } catch {
    return 'unavailable';
  } finally {
    if (pool) await pool.end().catch(() => {});
  }
}
