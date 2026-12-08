import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySandboxLinkPayment} from './stripe-link-confirmation.mjs';
const order={invoiceId:'11111111-1111-4111-8111-111111111111',userId:'22222222-2222-4222-8222-222222222222',reservationKey:'33333333-3333-4333-8333-333333333333',planId:'pro',amountCents:2900,currency:'usd',paymentLinkId:'plink_fixture',sessionId:null,createdAt:100,expiresAt:200};
const metadata={invoice_id:order.invoiceId,reservation_key:order.reservationKey,plan_id:'pro'};
const records=[
 {object:'payment_link',id:'plink_fixture',livemode:false,metadata,restrictions:{completed_sessions:{limit:1,count:1}}},
 {object:'checkout.session',id:'cs_test_fixture',livemode:false,metadata,payment_link:'plink_fixture',client_reference_id:order.reservationKey,mode:'subscription',currency:'usd',amount_total:2900,created:110,invoice:'in_fixture',subscription:'sub_fixture',status:'complete',payment_status:'paid'},
 {object:'list',has_more:false,data:[{object:'invoice_payment',livemode:false,id:'inpay_fixture',status:'paid',invoice:'in_fixture',currency:'usd',amount_paid:2900,payment:{type:'payment_intent',payment_intent:'pi_fixture'},status_transitions:{paid_at:120}}]},
 {object:'payment_intent',id:'pi_fixture',livemode:false,status:'succeeded',currency:'usd',amount:2900,amount_received:2900,latest_charge:'ch_fixture'},
 {object:'charge',id:'ch_fixture',livemode:false,payment_intent:'pi_fixture',currency:'usd',status:'succeeded',paid:true,captured:true,amount:2900,amount_captured:2900,amount_refunded:0,refunded:false,disputed:false}
];
const paths=['/v1/payment_links/plink_fixture','/v1/checkout/sessions/cs_test_fixture','/v1/invoice_payments','/v1/payment_intents/pi_fixture','/v1/charges/ch_fixture'];
function fixture({index=-1,patch={},input={},failure=false}={}){
 const calls=[];
 const fetcher=async(url,options)=>{
  const i=calls.length; calls.push(url);
  assert.equal(new URL(url).origin,'https://api.stripe.com');
  assert.equal(new URL(url).pathname,paths[i]);
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  if(i===2)assert.equal(new URL(url).searchParams.get('invoice'),'in_fixture');
  if(i===index&&failure)return {ok:false};
  return {ok:true,json:async()=>({...structuredClone(records[i]),...(i===index?patch:{})})};
 };
 return {calls,run:()=>verifySandboxLinkPayment({order,sessionId:'cs_test_fixture',secretKey:'sk_test_fixture',now:130,fetcher,...input})};
}
test('returns verified evidence only after all five provider reads',async()=>{
 const {run,calls}=fixture();const v=await run();
 assert.equal(v.action,'verified_candidate');assert.equal(v.invoiceId,order.invoiceId);
 assert.equal(v.externalPaymentId,'pi_fixture');assert.equal(v.chargeId,'ch_fixture');
 assert.equal(v.paidAt,120);assert.equal(calls.length,5);
});
for(const [name,index,patch,action] of [
 ['wrong link metadata',0,{metadata:{}},'mismatch'],
 ['multiple completed sessions',0,{restrictions:{completed_sessions:{limit:1,count:2}}},'mismatch'],
 ['wrong reference',1,{client_reference_id:'other'},'mismatch'],
 ['wrong session metadata',1,{metadata:{}},'mismatch'],
 ['wrong amount',1,{amount_total:1},'mismatch'],
 ['wrong currency',1,{currency:'eur'},'mismatch'],
 ['unpaid',1,{payment_status:'unpaid'},'blocked'],
 ['live session',1,{livemode:true},'mismatch'],
 ['multiple payments',2,{data:[...records[2].data,...records[2].data]},'blocked'],
 ['partial payment',2,{data:[{...records[2].data[0],amount_paid:100}]},'blocked'],
 ['late payment',2,{data:[{...records[2].data[0],status_transitions:{paid_at:201}}]},'blocked'],
 ['wrong intent',3,{id:'pi_other'},'blocked'],
 ['partial refund',4,{amount_refunded:1},'blocked'],
 ['full refund',4,{refunded:true,amount_refunded:2900},'blocked'],
 ['dispute',4,{disputed:true},'blocked'],
 ['uncaptured',4,{captured:false},'blocked'],
 ['wrong charge intent',4,{payment_intent:'pi_other'},'blocked']
])test(name,async()=>{const {run}=fixture({index,patch});assert.equal((await run()).action,action);});
test('expired and mismatched reservations blocked without provider access',async()=>{
 for(const input of [{now:200},{order:{...order,sessionId:'cs_test_other'}}]){
  const {run,calls}=fixture({input});assert.equal((await run()).action,'blocked');assert.equal(calls.length,0);
 }
});
test('provider failure never verifies payment',async()=>{
 for(let index=0;index<5;index++){const {run}=fixture({index,failure:true});assert.equal((await run()).action,'unavailable');}
});
test('live credentials rejected',async()=>{const {run,calls}=fixture({input:{secretKey:'sk_live_fixture'}});await assert.rejects(run());assert.equal(calls.length,0);});
