import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPilotInquiry, inspectPilotInquiry } from './pilot-order-intake.mjs';
import { buildPilotReport } from './mainnet-pilot-report.mjs';
const hash=i=>'0x'+i.toString(16).padStart(64,'0');
const makeReport=(hashes,missing=false)=>buildPilotReport(hashes,{
  read:async h=>missing?{hash:h,result:'not_found'}:{hash:h,result:'observed',status:'success',block:123,timestamp:null,from:null,to:null,declaredValueWei:'1',actualFeeWei:null},
  pause:async()=>{}
});
test('one-time USD 49 inquiry is not a payment, subscription or delivery authorization',()=>{
  const inquiry=createPilotInquiry([hash(1),hash(2)]);
  assert.equal(inquiry.quotedAmountCents,4900);assert.equal(inquiry.currency,'USD');
  assert.equal(inquiry.status,'inquiry_only');assert.equal(inquiry.paymentEnabled,false);assert.equal(inquiry.deliveryAuthorized,false);
  assert.ok(!('subscriptionId' in inquiry));assert.ok(!('receiptId' in inquiry));
  assert.match(inquiry.scopeSha256,/^[a-f0-9]{64}$/);
  assert.notEqual(createPilotInquiry([hash(1)]).inquiryId,createPilotInquiry([hash(1)]).inquiryId);
});
test('reject invalid, duplicate and oversized requests',()=>{
  for(const h of [[],['secret'],[hash(1),hash(1)],Array.from({length:21},(_,i)=>hash(i))])assert.throws(()=>createPilotInquiry(h));
});
test('full report matches inquiry but never authorizes delivery or payment',async()=>{
  const inquiry=createPilotInquiry([hash(1),hash(2)]),report=await makeReport(inquiry.hashes);
  const result=inspectPilotInquiry(inquiry,report);
  assert.equal(result.status,'independent_review_required');assert.equal(result.observed,2);
  assert.equal(result.deliveryAuthorized,false);assert.equal(result.paymentEnabled,false);
});
test('partial report remains incomplete, and different or reordered hashes are rejected',async()=>{
  const inquiry=createPilotInquiry([hash(1),hash(2)]),partial=await makeReport(inquiry.hashes,true);
  assert.equal(inspectPilotInquiry(inquiry,partial).status,'incomplete_source_review_required');
  for(const hashes of [[hash(2),hash(1)],[hash(1),hash(3)],[hash(1)]]) {
    const other=await makeReport(hashes);
    assert.throws(()=>inspectPilotInquiry(inquiry,other),/scope/);
  }
});
test('reject scope tampering, price changes, or approval claims',async()=>{
  const inquiry=createPilotInquiry([hash(1)]),report=await makeReport(inquiry.hashes);
  for(const change of [{scopeSha256:'0'.repeat(64)},{quotedAmountCents:1},{deliveryAuthorized:true},{paymentEnabled:true},{status:'paid'}])assert.throws(()=>inspectPilotInquiry({...inquiry,...change},report));
});
