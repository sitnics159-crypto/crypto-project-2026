import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preparePaynetOrder,matchPaynetFixture,createPaynetFixtureJournal} from './paynet-offline-contract.mjs';
const opts={mode:'offline_fixture',now:1000};
const input={invoiceId:'00000000-0000-4000-8000-000000000001',userId:'00000000-0000-4000-8000-000000000002',reservationKey:'00000000-0000-4000-8000-000000000003',amountCents:2900,currency:'EUR',status:'pending',expiresAt:2000};
const order=preparePaynetOrder(input,opts).order;
const evidence={provider:'paynet',mode:'offline_fixture',status:'paid',paymentId:'fixture_payment',eventId:'fixture_event',invoiceId:order.invoiceId,reservationKey:order.reservationKey,amountCents:2900,currency:'EUR',paidAt:1500};
test('Paynet contract defaults to disabled and rejects all live or sandbox modes',()=>{
 for(const mode of [undefined,'live','sandbox','production']){
  assert.equal(preparePaynetOrder(input,{mode}).action,'disabled');
  assert.equal(matchPaynetFixture(order,evidence,{mode}).action,'disabled');
 }
});
test('only valid pending EUR orders are prepared',()=>{
 assert.equal(preparePaynetOrder(input,opts).action,'fixture_prepared');
 for(const patch of [{currency:'USD'},{amountCents:0},{amountCents:29.5},{status:'paid'},{expiresAt:1000},{reservationKey:'invalid'},{userId:null}])assert.equal(preparePaynetOrder({...input,...patch},opts).action,'denied');
});
test('fixture evidence must match order, reservation, amount, currency and expiry',()=>{
 assert.equal(matchPaynetFixture(order,evidence,opts).action,'fixture_matched');
 for(const patch of [{mode:'live'},{provider:'stripe'},{status:'pending'},{invoiceId:input.userId},{reservationKey:input.userId},{amountCents:2899},{currency:'USD'},{paidAt:2001},{paymentId:''},{eventId:''}])assert.equal(matchPaynetFixture(order,{...evidence,...patch},opts).action,'unmatched');
});
test('duplicate synthetic evidence is recorded once and conflicts require review',()=>{
 const j=createPaynetFixtureJournal();
 assert.equal(j.record(order,evidence,opts).action,'fixture_recorded');
 for(let i=0;i<10;i++)assert.equal(j.record(order,evidence,opts).action,'fixture_duplicate');
 assert.equal(j.record(order,{...evidence,eventId:'another_event'},opts).action,'reconcile');
 assert.equal(j.record(order,{...evidence,paymentId:'another_payment'},opts).action,'reconcile');
 assert.equal(j.count(),1);
});
