import {createProductionIdentityBinder} from '../commercial/production-identity.mjs';
const issuer='https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const hosts=new Set(['ep-ancient-fog-bg5vp81z.c-9.eu-central-1.aws.neon.tech','ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech']);
export function productionIdentityConfig(env,authIssuer,accountDatabase){
 if(env.COMMERCIAL_PRODUCTION_IDENTITY_ENABLED!=='true')return null;
 return identityConnectionConfig(env,authIssuer,accountDatabase);
}
function identityConnectionConfig(env,authIssuer,accountDatabase){
 const url=new URL(env.COMMERCIAL_PRODUCTION_IDENTITY_DATABASE_URL);
 if(authIssuer!==issuer||!hosts.has(accountDatabase?.hostname)||accountDatabase.pathname!=='/neondb'||
 !hosts.has(url.hostname)||!['postgres:','postgresql:'].includes(url.protocol)||url.username!=='production_identity_worker'||
 !url.password||url.pathname!=='/neondb'||(url.port&&url.port!=='5432')||url.hash)throw Error('Invalid production identity configuration');
 url.search='';
 return {connectionString:url.href,authIssuer};
}
export const productionIdentityPermissionCheck=`SELECT current_user AS role,
 has_function_privilege(current_user,'commercial.bind_verified_production_identity(text,text)','EXECUTE') AS bind_ok,
 EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname=current_user AND (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)) AS elevated,
 EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=current_user) AS memberships,
 EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='commercial' AND c.relkind IN ('r','p','v','m','f') AND (has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES') OR has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER'))) AS write_ok,
 EXISTS (SELECT 1 FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE n.nspname='commercial' AND f.oid<> 'commercial.bind_verified_production_identity(text,text)'::regprocedure AND has_function_privilege(current_user,f.oid,'EXECUTE')) AS other_execute`;

async function verifiedIdentityPool(config,openPool) {
 if(!openPool){const {Pool}=await import('pg');openPool=options=>new Pool(options);}
 const db=openPool({connectionString:config.connectionString,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
 db.on('error',()=>{});
 try{
 const {rows}=await db.query(productionIdentityPermissionCheck);
 const p=rows?.[0];
 if(rows?.length!==1||p?.role!=='production_identity_worker'||p.bind_ok!==true||p.elevated!==false||p.memberships!==false||p.write_ok!==false||p.other_execute!==false)throw Error('Invalid production identity permissions');
 return db;
 }catch(error){await db.end();throw error;}
}

// The already opt-in commercial connection diagnostic checks both dedicated
// roles without binding a user, changing identity mode, or exposing a route.
export async function probeProductionIdentity(env,authIssuer,accountDatabase,{openPool}={}) {
 if(env.COMMERCIAL_MANUAL_ORDER_PROBE_ENABLED!=='true'||env.COMMERCIAL_PRODUCTION_IDENTITY_ENABLED==='true'||env.COMMERCIAL_GOOGLE_AUTH_ENABLED==='true'||env.COMMERCIAL_MANUAL_ORDERS_ENABLED==='true')return false;
 const config=identityConnectionConfig(env,authIssuer,accountDatabase);
 const db=await verifiedIdentityPool(config,openPool);
 await db.end();
 return true;
}
export async function installProductionIdentity(env,server,authIssuer,accountDatabase,{openPool}={}){
 const config=productionIdentityConfig(env,authIssuer,accountDatabase);
 if(!config)return undefined;
 const db=await verifiedIdentityPool(config,openPool);
 try{
 const bind=createProductionIdentityBinder({enabled:true,authIssuer,db});
 server.once('close',()=>{void db.end();});
 return bind;
 }catch(error){await db.end();throw error;}
}
