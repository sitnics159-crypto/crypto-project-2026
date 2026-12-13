import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectExpiredStripeTestOrder} from './stripe-expired-reconciliation.mjs';
const order={invoiceId:'00000000-0000-4000-8000-000000000111',reservationKey:'00000000-0000-4000-8000-000000000112',planId:'pro',amountCents:2900,currency:'usd',sessionExpiresAt:1000,sessionId:'cs_test_fixture'};
const session={object:'checkout.session',livemode:false,id:order.sessionId,mode:'subscription',expires_at:1000,client_reference_id:order.invoiceId,metadata:{invoice_id:order.invoiceId,reservation_key:order.reservationKey,plan_id:'pro'},amount_total:2900,currency:'usd',status:'complete',payment_status:'paid',invoice:'in_fixture',subscription:'sub_fixture',payment_intent:null};
const payment={object:'list',has_more:false,data:[{object:'invoice_payment',status:'paid',livemode:false,invoice:'in_fixture',amount_paid:2900,currency:'usd',id:'inpay_fixture',payment:{type:'payment_intent',payment_intent:'pi_fixture'}}]};
test('read-only reconciliation validates Stripe evidence before proposing recovery',async()=>{
 let calls=[];
 const inspect=(s=session,p=payment,o=order)=>inspectExpiredStripeTestOrder({order:o,secretKey:'sk_test_fixture',now:1001,fetcher:async(url,req)=>{
  assert.equal(req.method,'GET');calls.push(url);
  return {ok:true,json:async()=>url.includes('/invoice_payments')?p:s};
 }});
 assert.equal((await inspect()).action,'paid_recovery_candidate');
 assert.equal(calls.length,2);
 assert.equal((await inspect({...session,status:'expired',payment_status:'unpaid',invoice:null,subscription:null})).action,'expired_unpaid_candidate');
 assert.equal((await inspect({...session,status:'expired',payment_status:'unpaid'})).action,'blocked');
 for(const patch of [{livemode:true},{amount_total:1},{expires_at:999},{client_reference_id:'wrong'},{metadata:{}},{currency:'eur'}])assert.equal((await inspect({...session,...patch})).action,'mismatch');
 assert.equal((await inspect(session,{...payment,has_more:true})).action,'blocked');
 assert.equal((await inspect(session,payment,{...order,sessionId:null})).action,'unknown_session');
 assert.equal((await inspect(session,payment,{...order,sessionExpiresAt:2000})).action,'blocked');
 assert.equal((await inspectExpiredStripeTestOrder({order,secretKey:'sk_test_fixture',now:1001,fetcher:async()=>{throw Error('offline')}})).action,'unavailable');
 await assert.rejects(inspectExpiredStripeTestOrder({order,secretKey:'sk_live_fixture',now:1001}),/disabled/);
});
