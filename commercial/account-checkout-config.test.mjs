import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountCheckoutConfig} from '../server/account-checkout-config.mjs';

const env={
 STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED:'true',
 STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:'postgresql://stripe_checkout_worker:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=require',
 COMMERCIAL_ACCOUNT_ORIGIN:'https://example.com',
 STRIPE_TEST_SECRET_KEY:'sk_test_fixture',
 STRIPE_TEST_PRO_PRICE_ID:'price_fixture'
};
test('account checkout config is off by default',()=>{
 assert.equal(accountCheckoutConfig({}),null);
 assert.equal(accountCheckoutConfig({...env,STRIPE_TEST_ACCOUNT_CHECKOUT_ENABLED:'false'}),null);
});
test('account checkout only accepts isolated compute and dedicated role',()=>{
 const config=accountCheckoutConfig(env);
 assert.equal(new URL(config.connectionString).search,'');
 assert.equal(config.origin,'https://example.com');
 assert.equal(config.priceId,'price_fixture');
 const wrong=key=>({...env,STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL:env.STRIPE_TEST_ACCOUNT_CHECKOUT_DATABASE_URL.replace(...key)});
 for(const invalid of [
  wrong(['ep-winter-wind-bgurmbsv','ep-ancient-fog-bg5vp81z']),
  wrong(['stripe_checkout_worker','neondb_owner']),
  wrong(['stripe_checkout_worker','stripe_refund_worker']),
  wrong(['/neondb','/other']),
  {...env,STRIPE_TEST_SECRET_KEY:'sk_live_fixture'},
  {...env,STRIPE_TEST_PRO_PRICE_ID:''},
  {...env,COMMERCIAL_ACCOUNT_ORIGIN:'http://example.com'}
 ])assert.throws(()=>accountCheckoutConfig(invalid));
});
