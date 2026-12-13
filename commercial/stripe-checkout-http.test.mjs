import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHmac} from 'node:crypto';
import {createSepoliaHttpServer} from '../server/sepolia-http.mjs';
import {createStripeCheckoutReceiver,stripeCheckoutPath} from '../server/stripe-checkout-http.mjs';
const secret='whsec_fixture',secretKey='sk_test_fixture';
const invoiceId='00000000-0000-4000-8000-000000000001',reservationKey='00000000-0000-4000-8000-000000000002',subscriptionId='00000000-0000-4000-8000-000000000003';
const session={id:'cs_test_fixture',livemode:false,mode:'subscription',payment_status:'paid',amount_total:2900,currency:'usd',client_reference_id:invoiceId,metadata:{invoice_id:invoiceId,reservation_key:reservationKey,plan_id:'pro'},invoice:'in_fixture',subscription:'sub_fixture'};
function signed(patch={},eventPatch={}){
 const body=JSON.stringify({id:'evt_fixture',livemode:false,type:'checkout.session.completed',data:{object:{...session,...patch}},...eventPatch});
 const t=Math.floor(Date.now()/1000);
 return {method:'POST',body,headers:{'content-type':'application/json','stripe-signature':'t='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(body).digest('hex')}};
}
async function setup(t,{enabled=true,fail=false,unmatched=false}={}){
 const calls=[];let recorded=false,receiptWrites=0,activationAttempts=0;
 let activationUnavailable=fail;
 const stripeCheckout=createStripeCheckoutReceiver({enabled,secret,secretKey,
  db:{async query(sql,args){
   calls.push(sql);
   if(sql.includes('SELECT a.stripe_test_session_id'))return {rowCount:unmatched?0:1,rows:unmatched?[]:[{stripe_test_session_id:session.id,idempotency_key:reservationKey,id:invoiceId,plan_id:'pro',amount_cents:2900,currency:'usd'}]};
   if(sql.includes('INSERT INTO commercial.stripe_test_payment_receipts')){
    if(recorded)return {rowCount:0,rows:[]};
    recorded=true;receiptWrites++;return {rowCount:1,rows:[{payment_intent_id:'pi_fixture'}]};
   }
   if(sql.includes('SELECT 1 FROM commercial.stripe_test_payment_receipts'))return {rowCount:1,rows:[{}]};
   assert.match(sql,/activate_stripe_test_receipt/);
   assert.deepEqual(args,[invoiceId]);
   activationAttempts++;
   if(activationUnavailable)throw Error('fixture failure');
   return {rowCount:1,rows:[{subscription_id:subscriptionId}]};
  }},fetcher:async url=>{
   assert.equal(new URL(url).pathname,'/v1/invoice_payments');
   return {ok:true,json:async()=>({object:'list',has_more:false,data:[{object:'invoice_payment',id:'inpay_fixture',livemode:false,status:'paid',invoice:'in_fixture',amount_paid:2900,currency:'usd',payment:{type:'payment_intent',payment_intent:'pi_fixture'}}]})};
  }});
 const server=createSepoliaHttpServer({stripeCheckout});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 return {url:'http://127.0.0.1:'+server.address().port+stripeCheckoutPath,calls,recover:()=>{activationUnavailable=false;},stats:()=>({receiptWrites,activationAttempts})};
}
test('checkout webhook disabled by default',async t=>{
 const {url,calls}=await setup(t,{enabled:false});
 assert.equal((await fetch(url,signed())).status,404);
 assert.equal(calls.length,0);
});
test('paid test evidence activates only through the existing database function, including replay',async t=>{
 const {url,calls}=await setup(t);
 for(let n=0;n<2;n++){
  const response=await fetch(url,signed());
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{action:'activated_test'});
 }
 assert.equal(calls.filter(sql=>sql.includes('activate_stripe_test_receipt')).length,2);
});
test('checkout webhook rejects invalid and mismatched evidence',async t=>{
 const {url,calls}=await setup(t);
 assert.equal((await fetch(url)).status,405);
 assert.equal((await fetch(url+'?x=1',signed())).status,404);
 assert.equal((await fetch(url,signed({}, {livemode:true}))).status,400);
 const bad=signed();bad.headers['stripe-signature']='invalid';
 assert.equal((await fetch(url,bad)).status,400);
 assert.equal((await fetch(url,signed({amount_total:1}))).status,503);
 assert.equal((await fetch(url,signed({payment_status:'unpaid'}))).status,200);
 assert.equal((await fetch(url,signed({}, {type:'invoice.created'}))).status,200);
 const big=signed();big.body='x'.repeat(262145);
 assert.equal((await fetch(url,big)).status,413);
 assert.equal(calls.length,0);
});
test('unmatched session or activation failure is not acknowledged as successful',async t=>{
 for(const config of [{unmatched:true},{fail:true}]){
  const {url}=await setup(t,config);
  assert.equal((await fetch(url,signed())).status,503);
 }
});


test('signed HTTP delivery retries after receipt committed and activation temporarily failed',async t=>{
 const {url,recover,stats}=await setup(t,{fail:true});
 const first=await fetch(url,signed());
 assert.equal(first.status,503);
 assert.deepEqual(stats(),{receiptWrites:1,activationAttempts:1});
 recover();
 for(let n=0;n<2;n++){
  const response=await fetch(url,signed());
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{action:'activated_test'});
 }
 assert.deepEqual(stats(),{receiptWrites:1,activationAttempts:3});
});

test('tampered body and expired signed delivery never reach database',async t=>{
 const {url,calls}=await setup(t);
 const changed=signed();changed.body=changed.body.replace('2900','2901');
 assert.equal((await fetch(url,changed)).status,400);
 const stale=signed(),timestamp=Math.floor(Date.now()/1000)-301;
 stale.headers['stripe-signature']='t='+timestamp+',v1='+createHmac('sha256',secret).update(timestamp+'.').update(stale.body).digest('hex');
 assert.equal((await fetch(url,stale)).status,400);
 assert.equal(calls.length,0);
});
