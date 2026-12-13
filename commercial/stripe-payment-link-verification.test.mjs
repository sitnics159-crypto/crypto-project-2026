import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPaymentLinkOrder} from './stripe-payment-link-verification.mjs';
const order={invoiceId:'11111111-1111-4111-8111-111111111111',userId:'22222222-2222-4222-8222-222222222222',reservationKey:'33333333-3333-4333-8333-333333333333',planId:'pro',amountCents:2900,currency:'usd',sessionId:'cs_test_fixture',paymentLinkId:'plink_fixture'};
const session={object:'checkout.session',id:order.sessionId,livemode:false,payment_link:order.paymentLinkId,mode:'subscription',client_reference_id:order.reservationKey,amount_total:2900,currency:'usd',status:'complete',payment_status:'paid',invoice:'in_fixture',subscription:'sub_fixture'};
const payment={object:'invoice_payment',id:'inpay_fixture',status:'paid',livemode:false,invoice:'in_fixture',amount_paid:2900,currency:'usd',payment:{type:'payment_intent',payment_intent:'pi_fixture'}};
function setup(overrides={},sessionOverrides={},paymentOverrides={},listOverrides={}){
 const calls=[];
 const fetcher=async(url,options)=>{
  calls.push({url,options});
  const body=calls.length===1?{...session,...sessionOverrides}:{object:'list',has_more:false,data:[{...payment,...paymentOverrides}],...listOverrides};
  return {ok:true,json:async()=>body};
 };
 return {calls,input:{order,expectedLink:order.paymentLinkId,sessionId:order.sessionId,secretKey:'sk_test_fixture',fetcher,...overrides}};
}
test('bound paid order yields only a read-only candidate',async()=>{
 const {input,calls}=setup();
 assert.deepEqual(await inspectPaymentLinkOrder(input),{action:'paid_candidate',invoiceId:order.invoiceId,userId:order.userId,sessionId:order.sessionId,stripeInvoiceId:'in_fixture',stripeSubscriptionId:'sub_fixture',stripeInvoicePaymentId:'inpay_fixture',externalPaymentId:'pi_fixture'});
 assert.equal(calls.length,2);
 assert.ok(calls.every(c=>c.options.method==='GET'&&c.options.redirect==='error'));
});
for(const [name,patch] of Object.entries({wrongLink:{payment_link:'plink_other'},wrongReference:{client_reference_id:'other'},liveMode:{livemode:true},wrongAmount:{amount_total:2800},wrongCurrency:{currency:'mdl'},wrongSession:{id:'cs_test_other'},wrongMode:{mode:'payment'}})){
 test(name,async()=>{const {input,calls}=setup({},patch);assert.equal((await inspectPaymentLinkOrder(input)).action,'mismatch');assert.equal(calls.length,1);});
}
test('unbound session cannot be claimed',async()=>{
 const {input,calls}=setup({order:{...order,sessionId:null}});
 assert.equal((await inspectPaymentLinkOrder(input)).action,'blocked');assert.equal(calls.length,0);
});
test('unpaid or incomplete session is blocked',async()=>{
 for(const patch of [{payment_status:'unpaid'},{status:'open'}]){
  const {input}=setup({},patch);assert.equal((await inspectPaymentLinkOrder(input)).action,'blocked');
 }
});
test('partial or multiple invoice payments cannot qualify',async()=>{
 for(const opts of [[{amount_paid:1000},{}],[{},{data:[payment,payment]}],[{},{has_more:true}]]){
  const {input}=setup({}, {}, ...opts);assert.equal((await inspectPaymentLinkOrder(input)).action,'blocked');
 }
});
test('live key rejected',async()=>{const {input,calls}=setup({secretKey:'sk_live_fixture'});await assert.rejects(inspectPaymentLinkOrder(input));assert.equal(calls.length,0);});
test('provider failure returns unavailable',async()=>{const {input}=setup({fetcher:async()=>{throw Error('offline');}});assert.equal((await inspectPaymentLinkOrder(input)).action,'unavailable');});
