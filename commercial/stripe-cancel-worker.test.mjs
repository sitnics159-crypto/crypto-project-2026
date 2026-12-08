import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cancelRefundedStripeTestSubscription,runStripeCancellationBatch} from './stripe-cancel-worker.mjs';
const id='sub_fixture055',secretKey='sk_test_fixture';
const record=status=>({object:'subscription',id,livemode:false,status});
const response=x=>({ok:true,json:async()=>x});
test('disabled and live keys never contact Stripe',async()=>{
 const fetcher=()=>{assert.fail('unexpected request');};
 assert.equal(await cancelRefundedStripeTestSubscription({id,secretKey,fetcher}),'disabled');
 assert.equal(await cancelRefundedStripeTestSubscription({id,secretKey:'sk_live_fixture',enabled:true,fetcher}),'disabled');
});
test('cancel then independently confirm, never invoice or prorate',async()=>{
 const calls=[];const fetcher=async(url,o)=>{calls.push(o);return response(record(calls.length===1?'active':'canceled'));};
 assert.equal(await cancelRefundedStripeTestSubscription({id,secretKey,enabled:true,fetcher}),'canceled');
 assert.deepEqual(calls.map(x=>x.method),['GET','DELETE','GET']);
 assert.equal(calls[1].body,'invoice_now=false&prorate=false');
});
test('lost response retries via GET and avoids second cancellation',async()=>{
 let calls=0,deleted=false;
 const fetcher=async(url,o)=>{calls++;if(o.method==='DELETE'){deleted=true;throw Error('lost response');}return response(record(deleted?'canceled':'active'));};
 const args={id,secretKey,enabled:true,fetcher};
 assert.equal(await cancelRefundedStripeTestSubscription(args),'unavailable');
 assert.equal(await cancelRefundedStripeTestSubscription(args),'canceled');
 assert.equal(calls,3);
});
test('live or mismatched subscription cannot be canceled',async()=>{
 for(const patch of [{livemode:true},{id:'sub_other'}]){
  let calls=0;const fetcher=async()=>{calls++;return response({...record('active'),...patch});};
  assert.equal(await cancelRefundedStripeTestSubscription({id,secretKey,enabled:true,fetcher}),'reconcile');assert.equal(calls,1);
 }
});
test('batch exposes lost database acknowledgement',async()=>{
 const db={query:async(sql)=>{if(sql.includes('claim'))return {rows:[{payment_id:'00000000-0000-4000-8000-000000000055',lease_token:'00000000-0000-4000-8000-000000000056',stripe_subscription_id:id}]};throw Error('lost ack');}};
 assert.deepEqual(await runStripeCancellationBatch({db,enabled:true,secretKey,fetcher:async()=>response(record('canceled'))}),{action:'processed',results:[{action:'canceled',acknowledged:false}]});
});
