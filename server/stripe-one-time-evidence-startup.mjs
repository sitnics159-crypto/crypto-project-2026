import {createStandaloneTestReceiver} from '../commercial/stripe-one-time-evidence.mjs';
const origin='https://crypto-project-2026-auth-sandbox.onrender.com';
const hosts=new Set(['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech']);
export async function installStandaloneTestReceiver(env,server){
 if(env.STRIPE_TEST_ONE_TIME_ENABLED!=='true'||env.COMMERCIAL_ACCOUNT_ORIGIN!==origin||env.RENDER_EXTERNAL_URL!==origin)return undefined;
 const url=new URL(env.STRIPE_TEST_ONE_TIME_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!hosts.has(url.hostname)||url.username!=='stripe_one_time_worker'||!url.password||url.pathname!=='/neondb'||(url.port&&url.port!=='5432')||url.hash)throw Error('Invalid sandbox database');
 url.search='';
 const {Pool}=await import('pg');
 const db=new Pool({connectionString:url.href,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
 db.on('error',()=>{});
 try{
  const {rows:[r]}=await db.query(`SELECT current_user AS role, (SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls) FROM pg_roles WHERE rolname=current_user) AS restricted, has_table_privilege(current_user,'sandbox_evidence.stripe_one_time_receipts','SELECT') AS can_read, has_table_privilege(current_user,'sandbox_evidence.stripe_one_time_receipts','INSERT') AS can_insert, has_table_privilege(current_user,'sandbox_evidence.stripe_one_time_receipts','UPDATE,DELETE,TRUNCATE') AS can_change, has_schema_privilege(current_user,'sandbox_evidence','CREATE') AS can_create`);
  if(r?.role!=='stripe_one_time_worker'||r.restricted!==true||r.can_read!==true||r.can_insert!==true||r.can_change!==false||r.can_create!==false)throw Error('Unsafe sandbox role');
  const handler=createStandaloneTestReceiver({db,secret:env.STRIPE_TEST_ONE_TIME_WEBHOOK_SECRET,expected:{sessionId:env.STRIPE_TEST_ONE_TIME_SESSION_ID,paymentIntentId:env.STRIPE_TEST_ONE_TIME_PAYMENT_INTENT_ID}});
  server.once('close',()=>{void db.end();});
  return handler;
 }catch(e){await db.end();throw e;}
}
