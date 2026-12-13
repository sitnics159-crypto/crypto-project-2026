import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxRefundConfig} from './stripe-refund-startup.mjs';

const base = {
 STRIPE_TEST_REFUND_ENABLED:'true',
 STRIPE_TEST_DATABASE_URL:'postgresql://stripe_refund_worker:fixture@ep-winter-wind-bgurmbsv.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=require',
 STRIPE_TEST_SECRET_KEY:'sk_test_fixture',
 STRIPE_TEST_WEBHOOK_SECRET:'whsec_fixture'
};
test('sandbox refund startup is disabled unless explicitly enabled',()=>{
 assert.equal(sandboxRefundConfig({}),null);
 assert.equal(sandboxRefundConfig({...base,STRIPE_TEST_REFUND_ENABLED:'false'}),null);
});
test('only the dedicated direct and pooled test hosts are accepted',()=>{
 for(const host of ['ep-winter-wind-bgurmbsv','ep-winter-wind-bgurmbsv-pooler']){
  const config=sandboxRefundConfig({...base,STRIPE_TEST_DATABASE_URL:base.STRIPE_TEST_DATABASE_URL.replace('ep-winter-wind-bgurmbsv',host)});
  assert.equal(new URL(config.connectionString).search,'');
  assert.equal(new URL(config.connectionString).username,'stripe_refund_worker');
 }
});
test('rejects production, privileged roles, live keys and missing signing secret',()=>{
 for(const env of [
 {...base,STRIPE_TEST_DATABASE_URL:base.STRIPE_TEST_DATABASE_URL.replace('ep-winter-wind-bgurmbsv','ep-ancient-fog-bg5vp81z')},
 {...base,STRIPE_TEST_DATABASE_URL:base.STRIPE_TEST_DATABASE_URL.replace('stripe_refund_worker','neondb_owner')},
 {...base,STRIPE_TEST_SECRET_KEY:'sk_live_fixture'},
 {...base,STRIPE_TEST_WEBHOOK_SECRET:''},
 {...base,STRIPE_TEST_DATABASE_URL:base.STRIPE_TEST_DATABASE_URL.replace('/neondb','/other')}
 ]) assert.throws(()=>sandboxRefundConfig(env));
});
