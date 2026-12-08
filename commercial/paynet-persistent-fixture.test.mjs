import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPersistentPaynetFixture} from './paynet-persistent-fixture.mjs';
import {preparePaynetOrder} from './paynet-offline-contract.mjs';
const mode='offline_fixture';
const input={invoiceId:'00000000-0000-4000-8000-000000000001',userId:'00000000-0000-4000-8000-000000000002',reservationKey:'00000000-0000-4000-8000-000000000003',amountCents:2900,currency:'EUR',status:'pending',expiresAt:2000};
const order=preparePaynetOrder(input,{mode,now:1000}).order;
const evidence={provider:'paynet',mode,status:'paid',paymentId:'fixture_payment394',eventId:'fixture_event394',invoiceId:order.invoiceId,reservationKey:order.reservationKey,amountCents:2900,currency:'EUR',paidAt:1500};
test('disabled modes never query the database',async()=>{
 for(const mode of [undefined,'sandbox','live','production']){
  const a=createPersistentPaynetFixture({mode,db:{query:()=>assert.fail('unexpected SQL')}});
  assert.equal((await a.reserve(input)).action,'disabled');
  assert.equal((await a.record(order,evidence)).action,'disabled');
 }
});
test('adapter uses only parameterized fixture functions and rejects invalid evidence',async()=>{
 const calls=[];const a=createPersistentPaynetFixture({mode,db:{query:async(sql,args)=>{calls.push({sql,args});return {rows:[{action:sql.includes('reserve')?'fixture_reserved':'fixture_recorded'}]};}}});
 assert.equal((await a.reserve(input,{now:1000})).action,'fixture_reserved');
 assert.equal((await a.record(order,evidence)).action,'fixture_recorded');
 assert.deepEqual(calls[0].args,[input.invoiceId,input.userId,input.reservationKey,2900,'EUR',new Date(2000).toISOString()]);
 assert.deepEqual(calls[1].args,[input.invoiceId,input.reservationKey,evidence.paymentId,evidence.eventId,2900,'EUR',new Date(1500).toISOString()]);
 assert.match(calls[0].sql,/commercial\.reserve_paynet_fixture\(/);
 assert.match(calls[1].sql,/commercial\.record_paynet_fixture\(/);
 assert.equal((await a.record(order,{...evidence,amountCents:2899})).action,'unmatched');
 assert.equal((await a.record(order,{...evidence,paymentId:'real_payment'})).action,'denied');
 assert.equal(calls.length,2);
});
test('lost database response reconciles using identical identifiers after adapter restart',async()=>{
 let saved=false,firstArgs;
 const db={query:async(sql,args)=>{
  if(!saved){saved=true;firstArgs=args;throw Error('response lost after commit');}
  assert.deepEqual(args,firstArgs);return {rows:[{action:'fixture_duplicate'}]};
 }};
 assert.equal((await createPersistentPaynetFixture({mode,db}).record(order,evidence)).action,'reconcile');
 assert.equal((await createPersistentPaynetFixture({mode,db}).record(order,evidence)).action,'fixture_duplicate');
});
test('unknown or empty SQL response cannot authorize payment',async()=>{
 for(const rows of [[],[{action:'activated'}],[{action:'fixture_recorded'},{action:'fixture_recorded'}]]){
  const a=createPersistentPaynetFixture({mode,db:{query:async()=>({rows})}});
  assert.equal((await a.record(order,evidence)).action,'reconcile');
 }
});
