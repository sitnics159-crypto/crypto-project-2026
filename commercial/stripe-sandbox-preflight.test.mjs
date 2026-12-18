import test from 'node:test';
import assert from 'node:assert/strict';
import {stripeSandboxPreflight} from './stripe-sandbox-preflight.mjs';

const env={STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_EXPECTED_ACCOUNT_ID:'acct_fixture',STRIPE_TEST_PRO_PRICE_ID:'price_fixture',STRIPE_TEST_EXPECTED_AMOUNT_CENTS:'4900',STRIPE_TEST_EXPECTED_PRICE_TYPE:'one_time'};
function mock(overrides={},calls=[]){
 return async(url,opts)=>{
  calls.push(url);
  assert.equal(opts.method,'GET');
  assert.equal(opts.redirect,'error');
  const path=new URL(url).pathname;
  const data=path.endsWith('/account')?{object:'account',id:'acct_fixture',...overrides.account}:path.includes('/prices/')?{object:'price',id:'price_fixture',livemode:false,active:true,currency:'usd',unit_amount:4900,type:'one_time',...overrides.price}:{object:'list',data:[{object:'webhook_endpoint',livemode:false,status:'enabled',url:'https://crypto-project-2026-auth-sandbox.onrender.com/api/stripe/test/checkout-webhook',enabled_events:['checkout.session.completed','checkout.session.async_payment_succeeded'],...overrides.webhook}],...overrides.list};
  return {ok:true,json:async()=>data};
 };
}
test('matching sandbox account, 49 USD price and exact webhook pass read-only preflight',async()=>{
 const calls=[];
 assert.deepEqual(await stripeSandboxPreflight(env,mock({},calls)),{ready:true,codes:[]});
 assert.equal(calls.length,3);
 assert.ok(calls.every(s=>s.startsWith('https://api.stripe.com/v1/')));
});
test('live key rejected before network',async()=>{
 const result=await stripeSandboxPreflight({...env,STRIPE_TEST_SECRET_KEY:'sk_live_fixture'},()=>assert.fail('unexpected network'));
 assert.deepEqual(result,{ready:false,codes:['invalid_test_key']});
});
test('wrong account stops before price or webhook requests',async()=>{
 const calls=[];
 assert.deepEqual(await stripeSandboxPreflight(env,mock({account:{id:'acct_other'}},calls)),{ready:false,codes:['account_unverified_or_mismatch']});
 assert.equal(calls.length,1);
});
test('29 USD or a recurring price does not pass the requested 49 USD one-time check',async()=>{
 for(const price of [{unit_amount:2900},{type:'recurring'},{livemode:true},{active:false},{currency:'eur'}]){
  assert.deepEqual(await stripeSandboxPreflight(env,mock({price})),{ready:false,codes:['price_unverified_or_mismatch']});
 }
});
test('missing events, live, disabled or production webhook fail',async()=>{
 for(const webhook of [{enabled_events:['checkout.session.completed']},{status:'disabled'},{livemode:true},{url:'https://crypto-project-2026.onrender.com/api/stripe/test/checkout-webhook'}]){
  assert.deepEqual(await stripeSandboxPreflight(env,mock({webhook})),{ready:false,codes:['sandbox_webhook_missing_or_mismatch']});
 }
});
test('provider error is redacted and stops verification',async()=>{
 assert.deepEqual(await stripeSandboxPreflight(env,async()=>{throw Error('secret-provider-error');}),{ready:false,codes:['account_unverified_or_mismatch']});
});
test('truncated webhook enumeration fails closed',async()=>{
 assert.deepEqual(await stripeSandboxPreflight(env,mock({list:{data:[],has_more:true}})),{ready:false,codes:['webhook_list_incomplete']});
});
