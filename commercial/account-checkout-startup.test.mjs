import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutStartupConfig,verifyAccountCheckoutWorker,installAccountCheckout} from '../server/account-checkout-startup.mjs';
const authIssuer='https://ep-winter-wind-bgurmbsv.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const url='postgresql://stripe_checkout_worker:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb';
const env={STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED:'true',STRIPE_TEST_ACCOUNT_IDENTITY_ENABLED:'true',STRIPE_TEST_CHECKOUT_VERIFIED:'true',STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:url,COMMERCIAL_ACCOUNT_ORIGIN:'https://example.invalid',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_PRO_PRICE_ID:'price_fixture'};
const deps={authIssuer,accountDatabase:new URL(url),bindIdentity:()=>{},webhookReady:true};
test('checkout stays disabled until every explicit readiness gate is satisfied',async()=>{
 assert.equal(await installAccountCheckout({},null,{}),undefined);
 assert.ok(checkoutStartupConfig(env,deps));
 for(const key of ['STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED','STRIPE_TEST_ACCOUNT_IDENTITY_ENABLED','STRIPE_TEST_CHECKOUT_VERIFIED'])assert.equal(checkoutStartupConfig({...env,[key]:'false'},deps),null);
 assert.equal(checkoutStartupConfig(env,{...deps,webhookReady:false}),null);
 assert.equal(checkoutStartupConfig(env,{...deps,bindIdentity:undefined}),null);
 assert.throws(()=>checkoutStartupConfig(env,{...deps,authIssuer:'https://wrong.example/auth'}));
 assert.throws(()=>checkoutStartupConfig({...env,STRIPE_TEST_SECRET_KEY:'sk_live_fixture'},deps));
 assert.throws(()=>checkoutStartupConfig(env,{...deps,accountDatabase:new URL(url.replace('ep-winter-wind-bgurmbsv','ep-ancient-fog-bg5vp81z'))}));
});
test('checkout requires restricted role and denies every unsafe permission',async()=>{
 const good={role:'stripe_checkout_worker',reserve_ok:true,session_ok:true,role_ok:true,activate_ok:false,invoice_write:false,attempt_write:false,subscription_write:false,receipt_write:false,invoice_delete:false,attempt_delete:false,subscription_delete:false,schema_create:false};
 const db=p=>({query:async()=>({rows:[p]})});
 await verifyAccountCheckoutWorker(db(good));
 for(const [k,v] of Object.entries(good))await assert.rejects(verifyAccountCheckoutWorker(db({...good,[k]:typeof v==='boolean'?!v:'wrong'})),/Unsafe/);
 await assert.rejects(verifyAccountCheckoutWorker(db({})),/Unsafe/);
});
