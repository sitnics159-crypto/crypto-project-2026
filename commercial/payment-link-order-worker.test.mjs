import test from 'node:test';
import assert from 'node:assert/strict';
import {createSandboxPaymentLinkWorker} from './payment-link-order-worker.mjs';
const subject='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const order={userId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',invoiceId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',reservationKey:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',planId:'pro',amountCents:2900,currency:'usd',expiresAt:4102444800};
const link={object:'payment_link',livemode:false,active:true,id:'plink_fixture',currency:'usd',url:'https://buy.stripe.com/test_fixture',metadata:{invoice_id:order.invoiceId,reservation_key:order.reservationKey,plan_id:'pro'},restrictions:{completed_sessions:{limit:1,count:0}}};
function fixture({patch={},reservation=order,save=link.id,options={}}={}){
 const calls=[];
 const worker=createSandboxPaymentLinkWorker({enabled:true,secretKey:'sk_test_fixture',priceId:'price_fixture',reserve:async(s)=>{calls.push(['reserve',s]);return reservation;},persist:async(v)=>{calls.push(['persist',v]);return save;},fetcher:async(u,o)=>{calls.push(['stripe',u,o]);return {ok:true,json:async()=>({...link,...patch})};},...options});
 return {calls,run:()=>worker({subject,planId:'pro'})};
}
test('reserves first and persists unique link before returning URL',async()=>{
 const {calls,run}=fixture();
 const result=await run();
 assert.deepEqual(calls.map(c=>c[0]),['reserve','stripe','persist']);
 assert.equal(calls[0][1],subject);
 assert.equal(calls[1][2].headers['Idempotency-Key'],'payment-link-'+order.reservationKey);
 assert.equal(calls[1][2].body.get('restrictions[completed_sessions][limit]'),'1');
 assert.equal(calls[1][2].body.get('line_items[0][quantity]'),'1');
 assert.deepEqual(calls[2][1],{userId:order.userId,invoiceId:order.invoiceId,reservationKey:order.reservationKey,paymentLinkId:link.id});
 assert.equal(new URL(result.url).searchParams.get('client_reference_id'),order.reservationKey);
});
test('stable reservation yields same idempotency key across ten retries',async()=>{
 const {calls,run}=fixture();
 const results=await Promise.all(Array.from({length:10},()=>run()));
 assert.equal(new Set(results.map(r=>r.paymentLinkId)).size,1);
 assert.equal(new Set(calls.filter(c=>c[0]==='stripe').map(c=>c[2].headers['Idempotency-Key'])).size,1);
});
test('rejects invalid or expired reservation before provider call',async()=>{
 for(const reservation of [null,{...order,amountCents:1},{...order,expiresAt:1}]){
  const {calls,run}=fixture({reservation});await assert.rejects(run());assert.equal(calls.length,1);
 }
});
test('rejects wrong link details before persistence',async()=>{
 for(const patch of [{livemode:true},{currency:'mdl'},{url:'https://example.com/test_fixture'},{metadata:{}},{restrictions:{completed_sessions:{limit:1,count:1}}}]){
  const {calls,run}=fixture({patch});await assert.rejects(run());assert.equal(calls.length,2);
 }
});
test('does not return payment URL if durable write fails',async()=>{
 const {run}=fixture({save:null});await assert.rejects(run(),/not persisted/);
});
test('live configuration is rejected',()=>{
 assert.throws(()=>fixture({options:{secretKey:'sk_live_fixture'}}));
});
