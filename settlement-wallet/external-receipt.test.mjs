import test from 'node:test';
import assert from 'node:assert/strict';
import {createExternalReceiptCandidate,queueExternalReceiptCandidate} from './external-receipt.mjs';
const reference='12345678-1234-4234-8234-123456789abc';
const fixture={channel:'paypal',currency:'USD',amountMinor:'12345',evidenceRef:reference};

test('all approved external channels and currencies create pending review only',()=>{
 for(const channel of ['paypal','paynet','bank_card'])for(const currency of ['USD','MDL']){
  const c=createExternalReceiptCandidate({...fixture,channel,currency});
  assert.equal(c.state,'pending_independent_verification');
  assert.equal(c.contributesToBalance,false);
  assert.equal(c.contributesToRevenue,false);
  assert.ok(Object.isFrozen(c));
 }
});
test('unsupported rails and unstable amount representations fail closed',()=>{
 for(const x of [
  {channel:'bybit'},{currency:'USDT'},{currency:'CHF'},{amountMinor:0},{amountMinor:'0'},
  {amountMinor:'-1'},{amountMinor:'1.23'},{amountMinor:'01'},{amountMinor:'1e3'},
  {amountMinor:'1234567890123456789'},{evidenceRef:'provider-account-id'}
 ])assert.throws(()=>createExternalReceiptCandidate({...fixture,...x}));
});
test('extra fields and getters cannot inject secrets or self-confirm a receipt',()=>{
 for(const key of ['cardNumber','cvv','password','status','contributesToRevenue','notes']){
  assert.throws(()=>createExternalReceiptCandidate({...fixture,[key]:'fixture-sensitive'}),{message:'invalid_candidate_fields'});
 }
 let called=false;
 const input={...fixture};
 Object.defineProperty(input,'amountMinor',{get(){called=true;return '1';}});
 assert.throws(()=>createExternalReceiptCandidate(input),{message:'invalid_candidate_fields'});
 assert.equal(called,false);
});
test('same internal evidence reference is idempotent, even case changes',()=>{
 const initial=[];
 const a=queueExternalReceiptCandidate(initial,fixture);
 assert.equal(initial.length,0);
 assert.equal(a.added,true);
 const b=queueExternalReceiptCandidate(a.queue,{...fixture,evidenceRef:reference.toUpperCase()});
 assert.equal(b.added,false);
 assert.equal(b.queue.length,1);
 assert.throws(()=>queueExternalReceiptCandidate(b.queue,{...fixture,amountMinor:'1'}),{message:'conflicting_evidence_reference'});
 assert.equal(b.queue[0].contributesToRevenue,false);
});
