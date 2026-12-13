import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountCheckoutWorker} from './account-checkout-worker.mjs';
const ids=['00000000-0000-4000-8000-000000000111','00000000-0000-4000-8000-000000000112','00000000-0000-4000-8000-000000000113'];
test('timed checkout retries preserve key and expiry after lost response or persistence failure',async()=>{
 let expiry=Math.floor(Date.now()/1000)+2700, mode='network', calls=[], saved=0;
 const run=createAccountCheckoutWorker({timed:true,enabled:true,issuer:'https://fixture.invalid/auth',secretKey:'sk_test_fixture',priceId:'price_fixture',origin:'https://example.invalid',
 db:{async query(sql,args){
  if(sql.includes('reserve_timed_stripe_test_order'))return {rowCount:1,rows:[{user_id:ids[0],invoice_id:ids[1],reservation_key:ids[2],session_expires_at:String(expiry)}]};
  assert.deepEqual(args,[...ids,'cs_test_fixture']);
  if(mode==='save')throw Error('database unavailable');
  saved++;return {rowCount:1,rows:[{session_id:'cs_test_fixture'}]};
 }},fetcher:async(url,req)=>{
  calls.push([req.headers['Idempotency-Key'],req.body.toString()]);
  assert.equal(req.body.get('expires_at'),String(expiry));
  assert.equal(req.body.get('payment_method_types[0]'),'card');
  if(mode==='network')throw Error('lost response');
  return {ok:true,json:async()=>({id:'cs_test_fixture',livemode:false,url:'https://checkout.stripe.com/c/pay/cs_test_fixture',expires_at:expiry,status:mode==='closed'?'complete':'open',payment_status:mode==='closed'?'paid':'unpaid'})};
 }});
 const input={subject:'fixture',planId:'pro',amountCents:2900,currency:'usd'};
 await assert.rejects(run(input),/unavailable/);
 mode='save';await assert.rejects(run(input),/database unavailable/);
 mode='ok';assert.equal((await run(input)).id,'cs_test_fixture');
 assert.equal(saved,1);assert.equal(new Set(calls.map(JSON.stringify)).size,1);
 mode='closed';await assert.rejects(run(input),/reconciliation/);
 assert.equal(saved,1);
 expiry=Math.floor(Date.now()/1000)-1;
 const before=calls.length;await assert.rejects(run(input),/reconciliation/);assert.equal(calls.length,before);
});
