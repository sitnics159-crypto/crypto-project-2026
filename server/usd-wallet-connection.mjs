export async function installUsdWalletConnection({Pool,server,connectionString,report=console.info}) {
  // Only fixed, non-sensitive readiness codes; never log a URL, role, or error.
  const finish = (status, value=null) => {
    try { report(JSON.stringify({event:'usd_wallet_connection_probe',status})); } catch {}
    return value;
  };
  if (!connectionString) return finish('not_configured');
  let pool;
  try {
    const url = new URL(connectionString);
    if (!['postgres:','postgresql:'].includes(url.protocol) || url.username !== 'usd_wallet_app' || !url.password || url.hostname !== 'ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech' || url.pathname !== '/neondb') return finish('blocked');
    url.search = '';
    pool = new Pool({connectionString:url.href,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,query_timeout:5000,statement_timeout:5000});
    pool.on('error',()=>{});
    const {rows} = await pool.query(`SELECT current_user = 'usd_wallet_app' AS identity_ok,
      has_schema_privilege(current_user,'usd_wallet','USAGE') AS schema_ok,
      NOT has_schema_privilege(current_user,'usd_wallet','CREATE') AS schema_safe,
      (SELECT count(*)=5 AND bool_and(
        has_table_privilege(current_user,c.oid,'SELECT') = (c.relname IN ('accounts','balances','transactions'))
        AND NOT has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
      ) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='usd_wallet' AND c.relkind='r') AS tables_ok,
      (SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) FROM pg_roles WHERE rolname=current_user) AS role_safe`);
    if (!['identity_ok','schema_ok','schema_safe','tables_ok','role_safe'].every(k=>rows[0]?.[k]===true)) throw new Error('Permission check failed');
    server.once('close',()=>{void pool.end().catch(()=>{});});
    return finish('ready',pool);
  } catch {
    if(pool) await pool.end().catch(()=>{});
    return finish('blocked');
  }
}
