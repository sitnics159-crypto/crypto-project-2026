import {accountCheckoutConfig} from './account-checkout-config.mjs';
import {identityConfig} from './account-identity-startup.mjs';
import {createAccountCheckoutWorker} from '../commercial/account-checkout-worker.mjs';

export function checkoutStartupConfig(env,{authIssuer,accountDatabase,bindIdentity,webhookReady}={}){
 if(env.STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED!=='true')return null;
 // Explicit operator gate: set only after signed delivery and expiry recovery tests.
 if(env.STRIPE_TEST_CHECKOUT_VERIFIED!=='true'||webhookReady!==true||typeof bindIdentity!=='function')return null;
 const identity=identityConfig(env,authIssuer,accountDatabase);
 if(!identity)return null;
 const config=accountCheckoutConfig(env);
 if(!config||identity.connectionString!==config.connectionString)throw Error('Inconsistent Sandbox checkout configuration');
 return {...config,issuer:authIssuer};
}

export async function verifyAccountCheckoutWorker(db){
 const {rows:[p]}=await db.query(`SELECT current_user AS role,
 has_function_privilege(current_user,'commercial.reserve_timed_stripe_test_order(text,text)','EXECUTE') AS reserve_ok,
 has_function_privilege(current_user,'commercial.record_account_stripe_test_session(uuid,uuid,uuid,text)','EXECUTE') AS session_ok,
 has_function_privilege(current_user,'commercial.activate_stripe_test_receipt(uuid)','EXECUTE') AS activate_ok,
 has_any_column_privilege(current_user,'commercial.invoices','INSERT,UPDATE') AS invoice_write,
 has_any_column_privilege(current_user,'commercial.checkout_attempts','INSERT,UPDATE') AS attempt_write,
 has_any_column_privilege(current_user,'commercial.subscriptions','INSERT,UPDATE') AS subscription_write,
 has_any_column_privilege(current_user,'commercial.stripe_test_payment_receipts','INSERT,UPDATE') AS receipt_write,
 has_table_privilege(current_user,'commercial.invoices','DELETE') AS invoice_delete,
 has_table_privilege(current_user,'commercial.checkout_attempts','DELETE') AS attempt_delete,
 has_table_privilege(current_user,'commercial.subscriptions','DELETE') AS subscription_delete,
 has_schema_privilege(current_user,'commercial','CREATE') AS schema_create,
 (SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls) FROM pg_roles WHERE rolname=current_user) AS role_ok`);
 const required=['reserve_ok','session_ok','role_ok'];
 const forbidden=['activate_ok','invoice_write','attempt_write','subscription_write','receipt_write','invoice_delete','attempt_delete','subscription_delete','schema_create'];
 if(p?.role!=='stripe_checkout_worker'||!required.every(k=>p[k]===true)||!forbidden.every(k=>p[k]===false))throw Error('Unsafe Sandbox checkout worker permissions');
}
export async function installAccountCheckout(env,server,dependencies){
 const config=checkoutStartupConfig(env,dependencies);
 if(!config)return undefined;
 const {Pool}=await import('pg');
 const db=new Pool({connectionString:config.connectionString,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6000});
 db.on('error',()=>{});
 try{
  await verifyAccountCheckoutWorker(db);
  const checkout=createAccountCheckoutWorker({db,issuer:config.issuer,enabled:true,timed:true,secretKey:config.secretKey,priceId:config.priceId,origin:config.origin});
  server.once('close',()=>{void db.end();});
  return checkout;
 }catch(error){await db.end();throw error;}
}
