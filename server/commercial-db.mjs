export function commercialProbeFailure(error) {
  const code=error?.code;
  if (['28P01','28000'].includes(code)) return 'authentication_failed';
  if (code==='3D000') return 'database_missing';
  if (code==='42501') return 'permission_denied';
  if (['ENOTFOUND','EAI_AGAIN'].includes(code)) return 'dns_failure';
  if (['ETIMEDOUT','57014'].includes(code) || (!code && /^(timeout exceeded when trying to connect|Connection terminated due to connection timeout|Query read timeout)$/i.test(error?.message ?? ''))) return 'timeout';
  if (['ECONNREFUSED','ECONNRESET','08001','08006','57P03','53300','57P01','EPIPE','ENETUNREACH','EHOSTUNREACH'].includes(code)) return 'connection_unavailable';
  if (['CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','ERR_TLS_CERT_ALTNAME_INVALID'].includes(code)) return 'tls_verification_failed';
  return 'unknown_failure';
}
export async function probeCommercialDatabase({ url = process.env.DATABASE_URL, load = () => import('pg'), log = event => console.warn(JSON.stringify(event)), sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!url) return 'not_configured';
  for (let attempt = 1; attempt <= 3; attempt++) {
  let pool, retry = false;
  try {
    const parsed = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) return 'invalid_configuration';
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat']) parsed.searchParams.delete(key);
    const { Pool } = await load();
    pool = new Pool({ connectionString: parsed.toString(), ssl: { rejectUnauthorized: true }, max: 1, connectionTimeoutMillis: 15000, query_timeout: 15000, statement_timeout: 15000 });
    pool.on('error', () => {});
    const result = await pool.query('SELECT 1 AS ready');
    return result.rows[0]?.ready === 1 ? 'ready' : 'unavailable';
  } catch (error) {
    const code = commercialProbeFailure(error);
    log({event:'commercial_database_probe_failure',code});
    retry = attempt < 3 && (['timeout','connection_unavailable'].includes(code) || error?.code === 'EAI_AGAIN');
    if (!retry) return 'unavailable';
  } finally {
    if (pool) await pool.end().catch(() => {});
  }
    if (retry) await sleep(attempt * 2000);
  }
  return 'unavailable';
}
