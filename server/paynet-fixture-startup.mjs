import {readPaynetFixtureReport} from '../commercial/paynet-fixture-reconciliation.mjs';
import {createPersistentPaynetFixture} from '../commercial/paynet-persistent-fixture.mjs';
export function paynetFixtureConfig(env){
 if(env.PAYNET_FIXTURE_MODE!=='offline_fixture')return null;
 const u=new URL(env.PAYNET_FIXTURE_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.password||u.username!=='paynet_fixture_service'||u.pathname!=='/neondb'||!['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(u.hostname)||(u.port&&u.port!=='5432')||u.hash)throw Error('Invalid fixture database');
 if(env.DATABASE_URL){const primary=new URL(env.DATABASE_URL);if(primary.hostname.replace('-pooler.','.')===u.hostname.replace('-pooler.','.')&&primary.pathname===u.pathname)throw Error('Primary database forbidden');}
 u.search='';return u.href;
}
export async function verifyPaynetFixtureRole(db){
 const {rows}=await db.query(`SELECT current_user='paynet_fixture_service' AS identity,
 pg_has_role(current_user,'paynet_fixture_worker','MEMBER') AS member,
 has_function_privilege(current_user,'commercial.reserve_paynet_fixture(uuid,uuid,uuid,integer,text,timestamptz)','EXECUTE') AS reserve_ok,
 has_function_privilege(current_user,'commercial.record_paynet_fixture(uuid,uuid,text,text,integer,text,timestamptz)','EXECUTE') AS record_ok,
 has_function_privilege(current_user,'commercial.reconcile_paynet_fixtures()','EXECUTE') AS reconcile_ok,
 (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname=current_user) AS elevated,
 EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='commercial' AND t.relkind IN ('r','p') AND (has_table_privilege(current_user,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,SELECT') OR has_any_column_privilege(current_user,t.oid,'INSERT,UPDATE,SELECT'))) AS direct_access,
 EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='commercial' AND p.prosecdef AND p.oid NOT IN ('commercial.reserve_paynet_fixture(uuid,uuid,uuid,integer,text,timestamptz)'::regprocedure,'commercial.record_paynet_fixture(uuid,uuid,text,text,integer,text,timestamptz)'::regprocedure,'commercial.reconcile_paynet_fixtures()'::regprocedure) AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS other_definer`);
 const r=rows[0];return rows.length===1&&r.identity===true&&r.member===true&&r.reserve_ok===true&&r.record_ok===true&&r.reconcile_ok===true&&r.elevated===false&&r.direct_access===false&&r.other_definer===false;
}
// Internal adapter only. Never exposed as a public HTTP handler.
export async function openPaynetFixtureRuntime({env=process.env,poolFactory}={}){
 const url=paynetFixtureConfig(env);if(!url)return null;
 if(!poolFactory){const {Pool}=await import('pg');poolFactory=value=>new Pool({connectionString:value,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000});}
 const db=poolFactory(url);db.on?.('error',()=>{});
 try{if(!await verifyPaynetFixtureRole(db))throw Error('Unsafe fixture role');return {adapter:createPersistentPaynetFixture({db,mode:'offline_fixture'}),reconcile:()=>readPaynetFixtureReport(db),close:()=>db.end()};}
 catch{await db.end().catch(()=>{});throw Error('Paynet fixture database unavailable');}
}
// Startup performs permission probe only; no automatic creation of fake payments.
export async function probePaynetFixtureRuntime({env=process.env,poolFactory,log=e=>console.log(JSON.stringify(e))}={}){
 try{const runtime=await openPaynetFixtureRuntime({env,poolFactory});if(!runtime)return;await runtime.close();log({event:'paynet_fixture_ready',mode:'offline_fixture'});}
 catch{log({event:'paynet_fixture_unavailable'});}
}
