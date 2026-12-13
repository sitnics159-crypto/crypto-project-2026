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

test('restart after remote cancellation and lost acknowledgement preserves financial state',async()=>{
 const payment_id='00000000-0000-4000-8000-000000000055';
 const ledger=Object.freeze([{kind:'revenue',amount:2900},{kind:'expense',amount:2900}]);
 const before=JSON.stringify(ledger);let state='pending',lease=null,attempts=0,remote='active',deletes=0,failAck=true;
 const db={query:async(sql,args)=>{
  if(sql.includes('claim')){
   if(state!=='pending'||lease)return {rows:[]};
   lease='00000000-0000-4000-8000-'+String(++attempts).padStart(12,'0');
   return {rows:[{payment_id,lease_token:lease,stripe_subscription_id:id}]};
  }
  if(failAck)throw Error('connection lost after provider cancellation');
  assert.equal(args[0],payment_id);assert.equal(args[1],lease);assert.equal(args[2],'canceled');
  state='done';lease=null;return {rows:[{accepted:true}]};
 }};
 const fetcher=async(url,o)=>{if(o.method==='DELETE'){deletes++;assert.equal(o.body,'invoice_now=false&prorate=false');remote='canceled';}return response(record(remote));};
 const run=()=>runStripeCancellationBatch({db,enabled:true,secretKey,fetcher});
 assert.equal((await run()).results[0].acknowledged,false);
 assert.equal(remote,'canceled');assert.equal(state,'pending');
 assert.equal((await run()).results.length,0);
 // Simulate expiration of the abandoned database lease while worker is offline.
 lease=null;failAck=false;
 assert.equal((await run()).results[0].acknowledged,true);
 assert.equal(state,'done');assert.equal(deletes,1);assert.equal(attempts,2);
 assert.equal((await run()).results.length,0);
 assert.equal(JSON.stringify(ledger),before);
});
test('provider outage defers cancellation without performing DELETE',async()=>{
 const methods=[];const result=await cancelRefundedStripeTestSubscription({id,enabled:true,secretKey,fetcher:async(url,o)=>{methods.push(o.method);return {ok:false,status:503};}});
 assert.equal(result,'unavailable');assert.deepEqual(methods,['GET']);
});
test('database outage before claim prevents all provider operations',async()=>{
 const result=await runStripeCancellationBatch({db:{query:async()=>{throw Error('database offline');}},enabled:true,secretKey,fetcher:()=>assert.fail('Stripe must not be contacted')});
 assert.deepEqual(result,{action:'reconcile'});
});
