import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAccountCheckoutWorker} from './account-checkout-worker.mjs';
const ids=['00000000-0000-4000-8000-000000000111','00000000-0000-4000-8000-000000000112','00000000-0000-4000-8000-000000000113'];
const input={subject:'fixture-user',planId:'pro',amountCents:2900,currency:'usd'};
test('worker only uses restricted reservation and session functions',async()=>{
 const calls=[],keys=[];
 let failSave=false,unbound=false;
 const opts={issuer:'https://issuer.example/auth',enabled:true,secretKey:'sk_test_fixture',priceId:'price_fixture',origin:'https://example.com',db:{async query(sql,args){
  calls.push(sql);
  if(sql==='SELECT * FROM commercial.reserve_account_stripe_test_order($1,$2)'){
   assert.deepEqual(args,['https://issuer.example/auth','fixture-user']);
   return unbound?{rowCount:0,rows:[]}:{rowCount:1,rows:[{user_id:ids[0],invoice_id:ids[1],reservation_key:ids[2]}]};
  }
  assert.equal(sql,'SELECT commercial.record_account_stripe_test_session($1,$2,$3,$4) AS session_id');
  assert.deepEqual(args,[...ids,'cs_test_fixture']);
  return failSave?{rowCount:0,rows:[]}:{rowCount:1,rows:[{session_id:'cs_test_fixture'}]};
 }},fetcher:async(url,req)=>{
  assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(req.body.get('line_items[0][price]'),'price_fixture');
  keys.push(req.headers['Idempotency-Key']);
  return {ok:true,json:async()=>({id:'cs_test_fixture',livemode:false,url:'https://checkout.stripe.com/c/pay/cs_test_fixture'})};
 }};
 assert.throws(()=>createAccountCheckoutWorker({...opts,enabled:false}));
 assert.throws(()=>createAccountCheckoutWorker({...opts,secretKey:'sk_live_fixture'}));
 const run=createAccountCheckoutWorker(opts);
 await assert.rejects(run({...input,amountCents:1}));
 assert.equal(calls.length,0);
 unbound=true;
 await assert.rejects(run(input));
 assert.equal(keys.length,0);
 unbound=false;
 failSave=true;
 await assert.rejects(run(input),/not persisted/);
 failSave=false;
 assert.equal((await run(input)).id,'cs_test_fixture');
 assert.equal((await run(input)).id,'cs_test_fixture');
 assert.deepEqual(keys,Array(3).fill('checkout-'+ids[2]));
});
