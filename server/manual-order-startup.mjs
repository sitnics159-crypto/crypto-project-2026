import { createManualOrderService } from './manual-orders.mjs';

const issuer='https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const hosts=new Set(['ep-ancient-fog-bg5vp81z.c-9.eu-central-1.aws.neon.tech','ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech']);
const role='production_manual_order_worker';

export function manualOrderConfig(env,authIssuer,accountDatabase) {
  if (env.COMMERCIAL_MANUAL_ORDERS_ENABLED!=='true' ||
      env.COMMERCIAL_PRODUCTION_IDENTITY_ENABLED!=='true' ||
      env.COMMERCIAL_GOOGLE_AUTH_ENABLED!=='true' ||
      env.COMMERCIAL_GOOGLE_SESSION_ONLY_ENABLED==='true') return null;
  return manualOrderConnectionConfig(env,authIssuer,accountDatabase);
}

function manualOrderConnectionConfig(env,authIssuer,accountDatabase) {
  const url=new URL(env.COMMERCIAL_MANUAL_ORDER_DATABASE_URL);
  if (authIssuer!==issuer || !hosts.has(accountDatabase?.hostname) || accountDatabase.pathname!=='/neondb' ||
      !hosts.has(url.hostname)||!['postgres:','postgresql:'].includes(url.protocol)||
      url.username!==role||!url.password||url.pathname!=='/neondb'||
      (url.port&&url.port!=='5432')||url.hash) throw Error('Invalid manual order configuration');
  url.search='';
  return {connectionString:url.href,authIssuer};
}

// Keep the account reader, identity worker and order worker separate.
// Catalog privileges are checked at startup, not inferred from a URL.
export const manualOrderPermissionCheck=`SELECT current_user AS role,
 EXISTS (SELECT 1 FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
  WHERE n.nspname='commercial' AND f.oid=to_regprocedure('commercial.request_manual_order(text,text,text)')
  AND f.prosecdef AND f.proowner<>current_user::regrole::oid
  AND f.proconfig @> ARRAY['search_path=pg_catalog']::text[]
  AND has_function_privilege(current_user,f.oid,'EXECUTE')) AS order_ok,
 EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname=current_user
  AND (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)) AS elevated,
 EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member
  WHERE r.rolname=current_user) AS memberships,
 EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname IN ('commercial','neon_auth','owner_finance','wallet_ownership','public')
  AND has_schema_privilege(current_user,n.oid,'CREATE')) AS schema_create,
 EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('commercial','neon_auth','owner_finance','wallet_ownership','public')
  AND c.relkind IN ('r','p','v','m','f')
  AND (has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    OR has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER'))) AS table_access,
 EXISTS (SELECT 1 FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
  WHERE n.nspname='commercial' AND f.oid IS DISTINCT FROM to_regprocedure('commercial.request_manual_order(text,text,text)')
  AND has_function_privilege(current_user,f.oid,'EXECUTE')) AS other_execute`;

async function verifiedOrderPool(config,openPool) {
  if (!openPool) {
    const {Pool}=await import('pg');
    openPool=options=>new Pool(options);
  }
  const db=openPool({connectionString:config.connectionString,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
  db.on('error',()=>{});
  try {
    const result=await db.query(manualOrderPermissionCheck);
    const p=result.rows?.[0];
    if(result.rows?.length!==1||p?.role!==role||p.order_ok!==true||p.elevated!==false||
       p.memberships!==false||p.schema_create!==false||p.table_access!==false||p.other_execute!==false)
      throw Error('Invalid manual order permissions');
    return db;
  } catch(error) {
    await db.end();
    throw error;
  }
}

// Explicit opt-in, catalog-only probe. It does not call the order function,
// return a service, register a client route, change identity mode or write data.
export async function probeProductionManualOrders(env,authIssuer,accountDatabase,{openPool}={}) {
  if (env.COMMERCIAL_MANUAL_ORDER_PROBE_ENABLED!=='true' ||
      env.COMMERCIAL_MANUAL_ORDERS_ENABLED==='true') return false;
  const config=manualOrderConnectionConfig(env,authIssuer,accountDatabase);
  const db=await verifiedOrderPool(config,openPool);
  await db.end();
  return true;
}

export async function installProductionManualOrders(env,server,authIssuer,accountDatabase,{openPool}={}) {
  const config=manualOrderConfig(env,authIssuer,accountDatabase);
  if (!config) return undefined;
  const db=await verifiedOrderPool(config,openPool);
  try {
    const request=createManualOrderService(db,config.authIssuer);
    server.once('close',()=>{void db.end();});
    return request;
  } catch(error) {
    await db.end();
    throw error;
  }
}
