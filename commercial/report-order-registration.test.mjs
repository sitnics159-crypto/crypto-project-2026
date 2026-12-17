import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerReportOrder } from './report-order-registration.mjs';

const id='00000000-0000-4000-8000-000000000001';
const customerId='00000000-0000-4000-8000-000000000002';
const expiresAt='2099-01-01T00:00:00.000Z';
const sku='ethereum-mainnet-research-pilot-v1';
const hashes=['0x'+'a'.repeat(64)];
const inquiry={version:'pilot-inquiry-v1',inquiryId:id,sku,network:'Ethereum Mainnet',hashes,
  scopeSha256:createHash('sha256').update(JSON.stringify({sku,network:'Ethereum Mainnet',hashes})).digest('hex'),
  quotedAmountCents:4900,currency:'USD',status:'inquiry_only',paymentEnabled:false,deliveryAuthorized:false};
const request={inquiry,customerId,expiresAt,operatorApproved:true};

function fakeDb(existing=null) {
 const calls=[];
 return {calls, get row(){return existing;}, async query(sql,params){
   calls.push({sql,params});
   if(sql.startsWith('INSERT')){
     assert.match(sql,/ON CONFLICT \(id\) DO NOTHING/);
     assert.match(sql,/statement_timestamp\(\)/);
     assert.doesNotMatch(sql,/receipt_id|live_payment_approved|UPDATE|settle|subscriptions/i);
     if(existing || Date.parse(params[3])<=Date.now())return {rows:[]};
     existing=structuredClone(params);return {rows:[{id:params[0]}]};
   }
   assert.match(sql,/^SELECT id::text/);
   assert.match(sql,/amount_cents=4900 AND currency='USD'/);
   return {rows:existing?[{id:existing[0],same_request:JSON.stringify(existing)===JSON.stringify(params)}]:[]};
 }};
}
test('creates one USD 49 order without approving payment and replays idempotently',async()=>{
 const db=fakeDb();
 assert.deepEqual(await registerReportOrder(db,request),{id,created:true});
 assert.deepEqual(await registerReportOrder(db,request),{id,created:false});
 assert.deepEqual(db.row,[id,customerId,hashes,expiresAt]);
 assert.equal(db.calls.length,3);
});
test('retry after ambiguous committed insert returns the same order',async()=>{
 const db=fakeDb();
 const uncertain={query:async(...args)=>{await db.query(...args);throw Error('connection lost');}};
 await assert.rejects(registerReportOrder(uncertain,request),/connection lost/);
 assert.deepEqual(await registerReportOrder(db,request),{id,created:false});
});
test('same inquiry with changed customer, expiry or scope is rejected',async()=>{
 const db=fakeDb();await registerReportOrder(db,request);
 const changedHashes=['0x'+'b'.repeat(64)];
 const changed={...inquiry,hashes:changedHashes,scopeSha256:createHash('sha256').update(JSON.stringify({sku,network:'Ethereum Mainnet',hashes:changedHashes})).digest('hex')};
 for(const change of [{customerId:id},{expiresAt:'2099-01-02T00:00:00.000Z'},{inquiry:changed}])
   await assert.rejects(registerReportOrder(db,{...request,...change}),/conflicting/);
 assert.deepEqual(db.row,[id,customerId,hashes,expiresAt]);
});
test('rejects expired new order, permits exact replay of already registered expired order',async()=>{
 const old='2000-01-01T00:00:00.000Z';
 await assert.rejects(registerReportOrder(fakeDb(),{...request,expiresAt:old}),/Expired/);
 assert.deepEqual(await registerReportOrder(fakeDb([id,customerId,hashes,old]),{...request,expiresAt:old}),{id,created:false});
});
test('rejects test-like or malformed input before querying',async()=>{
 const db=fakeDb();
 for(const change of [{operatorApproved:false},{customerId:'x'},{expiresAt:'invalid'},
  {inquiry:{...inquiry,quotedAmountCents:1}},{inquiry:{...inquiry,currency:'USDT'}},
  {inquiry:{...inquiry,paymentEnabled:true}},{inquiry:{...inquiry,scopeSha256:'bad'}},
  {inquiry:{...inquiry,hashes:[...hashes,...hashes]}},{inquiry:{...inquiry,inquiryId:'bad'}}])
   await assert.rejects(registerReportOrder(db,{...request,...change}));
 assert.equal(db.calls.length,0);
});
test('rejects malformed database result',async()=>{
 await assert.rejects(registerReportOrder({query:async()=>({rows:[{id:customerId}]})},request),/Invalid report registration result/);
});
