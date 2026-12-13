import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxCheckoutWebhookConfig,verifyCheckoutWorker,installStripeCheckoutReceiver} from '../server/stripe-checkout-startup.mjs';

const env={STRIPE_TEST_CHECKOUT_WEBHOOK_ENABLED:'true',
 STRIPE_TEST_ACTIVATION_DATABASE_URL:'postgresql://stripe_activation_worker:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=disable',
 STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_CHECKOUT_WEBHOOK_SECRET:'whsec_fixture'};
test('checkout webhook is off by default',async()=>{
 assert.equal(sandboxCheckoutWebhookConfig({}),null);
 assert.equal(await installStripeCheckoutReceiver({},{}),undefined);
});
test('checkout webhook accepts only isolated compute, role and test key',()=>{
 assert.equal(new URL(sandboxCheckoutWebhookConfig(env).connectionString).search,'');
 for(const [key,value] of [
  ['STRIPE_TEST_ACTIVATION_DATABASE_URL',env.STRIPE_TEST_ACTIVATION_DATABASE_URL.replace('ep-winter-wind-bgurmbsv','ep-ancient-fog-bg5vp81z')],
  ['STRIPE_TEST_ACTIVATION_DATABASE_URL',env.STRIPE_TEST_ACTIVATION_DATABASE_URL.replace('stripe_activation_worker','stripe_checkout_worker')],
  ['STRIPE_TEST_ACTIVATION_DATABASE_URL',env.STRIPE_TEST_ACTIVATION_DATABASE_URL.replace('stripe_activation_worker','neondb_owner')],
  ['STRIPE_TEST_ACTIVATION_DATABASE_URL',env.STRIPE_TEST_ACTIVATION_DATABASE_URL.replace('/neondb','/other')],
  ['STRIPE_TEST_SECRET_KEY','sk_live_fixture'],
  ['STRIPE_TEST_CHECKOUT_WEBHOOK_SECRET','']
 ]) assert.throws(()=>sandboxCheckoutWebhookConfig({...env,[key]:value}));
});
test('startup rejects unexpected or excessive database permissions',async()=>{
 const good={role:'stripe_activation_worker',schema_ok:true,activate_ok:true,attempts_read:true,invoices_read:true,receipts_read:true,receipt_insert:true,binding_update:true,role_ok:true,schema_create:false,amount_update:false,receipt_delete:false,subscription_write:false,ledger_write:false,payments_write:false,invoice_write:false,attempt_write:false};
 const db=check=>({query:async()=>({rows:[check]})});
 await verifyCheckoutWorker(db(good));
 for(const [key,value] of Object.entries(good)){
  await assert.rejects(verifyCheckoutWorker(db({...good,[key]:typeof value==='boolean'?!value:'wrong_role'})),/Unsafe/);
 }
 await assert.rejects(verifyCheckoutWorker(db({})),/Unsafe/);
});
