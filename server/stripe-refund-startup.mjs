import {createStripeRefundReceiver} from './stripe-refund-http.mjs';

// Never reuse the production connection string. Only this existing isolated
// Neon compute is permitted; a branch replacement requires a reviewed change.
export function sandboxRefundConfig(env){
 if(env.STRIPE_TEST_REFUND_ENABLED!=='true')return null;
 const url=new URL(env.STRIPE_TEST_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||
 !['ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech','ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'].includes(url.hostname)||
 url.username!=='stripe_refund_worker'||!url.password||url.pathname!=='/neondb'||
 (url.port&&url.port!=='5432')||url.hash||
 !/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_SECRET_KEY??'')||
 !/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_WEBHOOK_SECRET??''))throw new Error('Invalid sandbox refund configuration');
 url.search='';
 return {connectionString:url.href,secretKey:env.STRIPE_TEST_SECRET_KEY,secret:env.STRIPE_TEST_WEBHOOK_SECRET};
}
export async function installStripeRefundReceiver(env,server){
 const config=sandboxRefundConfig(env);
 if(!config)return undefined;
 const {Pool}=await import('pg');
 const db=new Pool({connectionString:config.connectionString,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
 db.on('error',()=>{});
 try{
  const {rows:[check]}=await db.query(`SELECT current_user AS role,
   has_schema_privilege(current_user,'commercial','USAGE') AS schema_ok,
   has_function_privilege(current_user,'commercial.apply_stripe_test_refund(text,text,text,integer,text)','EXECUTE') AS execute_ok,
   has_table_privilege(current_user,'commercial.test_ledger','INSERT') AS ledger_insert,
   has_table_privilege(current_user,'commercial.subscriptions','UPDATE') AS subscription_update,
   has_table_privilege(current_user,'commercial.stripe_test_refunds','INSERT') AS refund_insert`);
  if(check?.role!=='stripe_refund_worker'||!check.schema_ok||!check.execute_ok||check.ledger_insert||check.subscription_update||check.refund_insert)throw new Error('Unsafe sandbox refund permissions');
  const handler=createStripeRefundReceiver({enabled:true,db,secret:config.secret,secretKey:config.secretKey});
  server.once('close',()=>{void db.end();});
  return handler;
 }catch(error){await db.end();throw error;}
}
