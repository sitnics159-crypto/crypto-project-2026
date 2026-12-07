import {createStripeCheckoutReceiver} from './stripe-checkout-http.mjs';

const hosts=new Set([
 'ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech',
 'ep-winter-wind-bgurmbsv-pooler.c-9.eu-central-1.aws.neon.tech'
]);
export function sandboxCheckoutWebhookConfig(env){
 if(env.STRIPE_TEST_CHECKOUT_WEBHOOK_ENABLED!=='true')return null;
 const url=new URL(env.STRIPE_TEST_ACTIVATION_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!hosts.has(url.hostname)||
    url.username!=='stripe_activation_worker'||!url.password||url.pathname!=='/neondb'||
    (url.port&&url.port!=='5432')||url.hash||
    !/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_SECRET_KEY??'')||
    !/^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_CHECKOUT_WEBHOOK_SECRET??'')){
  throw Error('Invalid isolated checkout webhook configuration');
 }
 url.search='';
 return {connectionString:url.href,secretKey:env.STRIPE_TEST_SECRET_KEY,secret:env.STRIPE_TEST_CHECKOUT_WEBHOOK_SECRET};
}

export async function verifyCheckoutWorker(db){
 const {rows:[check]}=await db.query(`SELECT current_user AS role,
  has_schema_privilege(current_user,'commercial','USAGE') AS schema_ok,
  has_schema_privilege(current_user,'commercial','CREATE') AS schema_create,
  has_function_privilege(current_user,'commercial.activate_stripe_test_receipt(uuid)','EXECUTE') AS activate_ok,
  has_table_privilege(current_user,'commercial.checkout_attempts','SELECT') AS attempts_read,
  has_table_privilege(current_user,'commercial.invoices','SELECT') AS invoices_read,
  has_table_privilege(current_user,'commercial.stripe_test_payment_receipts','SELECT') AS receipts_read,
  has_column_privilege(current_user,'commercial.stripe_test_payment_receipts','payment_intent_id','INSERT') AS receipt_insert,
  has_column_privilege(current_user,'commercial.stripe_test_payment_receipts','stripe_subscription_id','UPDATE') AS binding_update,
  has_column_privilege(current_user,'commercial.stripe_test_payment_receipts','amount_cents','UPDATE') AS amount_update,
  has_table_privilege(current_user,'commercial.stripe_test_payment_receipts','DELETE') AS receipt_delete,
  has_any_column_privilege(current_user,'commercial.subscriptions','UPDATE,INSERT') AS subscription_write,
  has_any_column_privilege(current_user,'commercial.test_ledger','UPDATE,INSERT') AS ledger_write,
  has_any_column_privilege(current_user,'commercial.test_payments','UPDATE,INSERT') AS payments_write,
  has_any_column_privilege(current_user,'commercial.invoices','UPDATE,INSERT') AS invoice_write,
  has_any_column_privilege(current_user,'commercial.checkout_attempts','UPDATE,INSERT') AS attempt_write,
  (SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls) FROM pg_roles WHERE rolname=current_user) AS role_ok`);
 const required=['schema_ok','activate_ok','attempts_read','invoices_read','receipts_read','receipt_insert','binding_update','role_ok'];
 const forbidden=['schema_create','amount_update','receipt_delete','subscription_write','ledger_write','payments_write','invoice_write','attempt_write'];
 if(check?.role!=='stripe_activation_worker'||!required.every(k=>check[k]===true)||!forbidden.every(k=>check[k]===false))throw Error('Unsafe checkout webhook permissions');
}

export async function installStripeCheckoutReceiver(env,server){
 const config=sandboxCheckoutWebhookConfig(env);
 if(!config)return undefined;
 const {Pool}=await import('pg');
 const db=new Pool({connectionString:config.connectionString,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
 db.on('error',()=>{});
 try{
  await verifyCheckoutWorker(db);
  const handler=createStripeCheckoutReceiver({enabled:true,db,secret:config.secret,secretKey:config.secretKey});
  server.once('close',()=>{void db.end();});
  return handler;
 }catch(error){await db.end();throw error;}
}
