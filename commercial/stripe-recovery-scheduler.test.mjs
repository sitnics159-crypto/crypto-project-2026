import test from 'node:test';
import assert from 'node:assert/strict';
import {runStripeRecoveryBatch,startStripeRecoveryScheduler} from './stripe-recovery-scheduler.mjs';
const invoice_id='11111111-1111-4111-8111-111111111111',lease_token='22222222-2222-4222-8222-222222222222';
test('disabled and live credentials do not access recovery queue',async()=>{
 const db={query(){throw Error('unexpected query');}};
 for(const input of [{enabled:false,secretKey:'sk_test_fixture'},{enabled:true,secretKey:'sk_live_fixture'}]){
  assert.equal((await runStripeRecoveryBatch({db,...input})).action,'disabled');
  startStripeRecoveryScheduler({db,...input}).stop();
 }
});
test('batch reports lost acknowledgement without claiming success',async()=>{
 const db={query:async(sql,args)=>{
  if(sql.includes('claim_'))return {rows:[{invoice_id,lease_token}]};
  if(sql.includes('read_expired'))return {rows:[]};
  assert.deepEqual(args,[invoice_id,lease_token,'blocked']);
  return {rows:[{accepted:false}]};
 }};
 assert.deepEqual(await runStripeRecoveryBatch({db,enabled:true,secretKey:'sk_test_fixture'}),{action:'processed',results:[{invoiceId:invoice_id,action:'blocked',acknowledged:false}]});
});
test('invalid batch and timer limits rejected',async()=>{
 assert.equal((await runStripeRecoveryBatch({enabled:true,secretKey:'sk_test_fixture',limit:11})).action,'blocked');
 assert.throws(()=>startStripeRecoveryScheduler({enabled:true,secretKey:'sk_test_fixture',intervalMs:1}),/Invalid recovery interval/);
});
