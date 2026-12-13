import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHmac} from 'node:crypto';
import {createAccountCheckoutWorker} from './account-checkout-worker.mjs';
import {createSepoliaHttpServer} from '../server/sepolia-http.mjs';
import {createStripeCheckoutReceiver,stripeCheckoutPath} from '../server/stripe-checkout-http.mjs';
import {createStripeRefundReceiver,stripeRefundPath} from '../server/stripe-refund-http.mjs';

// Offline orchestration regression; SQL and external delivery are tested separately.
test('Professional reservation, signed payment retry and signed refund share one order',async t=>{
 const [user,invoice,key,subscription]=[1,2,3,4].map(n=>'00000000-0000-4000-8000-00000000000'+n);
 const issuer='https://fixture.example/auth',subject='fixture-subject',secret='whsec_fixture',secretKey='sk_test_fixture';
 const expires=Math.floor(Date.now()/1000)+3600;
 let session,receipt,active=false,refunded=false,down=true,activations=0,refunds=0;
 const one=row=>({rowCount:1,rows:[row]}),none=()=>({rowCount:0,rows:[]});
 const refund={object:'refund',id:'re_fixture',payment_intent:'pi_fixture',charge:'ch_fixture',status:'succeeded',currency:'usd',amount:2900};
 const charge={object:'charge',id:'ch_fixture',payment_intent:'pi_fixture',livemode:false,currency:'usd',paid:true,refunded:true,amount:2900,amount_refunded:2900};
 const fetcher=async(url,req)=>{
  const p=new URL(url).pathname;
  if(p==='/v1/checkout/sessions'){
   assert.equal(req.method,'POST');
   assert.equal(req.body.get('metadata[invoice_id]'),invoice);
   assert.equal(req.body.get('metadata[reservation_key]'),key);
   assert.equal(req.headers['Idempotency-Key'],'checkout-'+key);
   return {ok:true,json:async()=>({id:'cs_test_fixture',livemode:false,url:'https://checkout.stripe.com/c/pay/cs_test_fixture',expires_at:expires,status:'open',payment_status:'unpaid'})};
  }
  assert.equal(req.method,'GET');
  if(p==='/v1/invoice_payments')return {ok:true,json:async()=>({object:'list',has_more:false,data:[{object:'invoice_payment',id:'inpay_fixture',livemode:false,status:'paid',invoice:'in_fixture',amount_paid:2900,currency:'usd',payment:{type:'payment_intent',payment_intent:'pi_fixture'}}]})};
  if(p==='/v1/refunds/re_fixture')return {ok:true,json:async()=>refund};
  if(p==='/v1/charges/ch_fixture')return {ok:true,json:async()=>charge};
  assert.fail('Unexpected provider request');
 };
 const checkout=createAccountCheckoutWorker({enabled:true,timed:true,issuer,secretKey,priceId:'price_fixture',origin:'https://fixture.example',fetcher,db:{async query(sql,args){
  if(sql.includes('reserve_timed_stripe_test_order')){
   assert.deepEqual(args,[issuer,subject]);
   return one({user_id:user,invoice_id:invoice,reservation_key:key,session_expires_at:expires});
  }
  assert.match(sql,/record_account_stripe_test_session/);
  assert.deepEqual(args,[user,invoice,key,'cs_test_fixture']);
  session=args[3];return one({session_id:session});
 }}});
 const stripeCheckout=createStripeCheckoutReceiver({enabled:true,secret,secretKey,fetcher,db:{async query(sql,args){
  if(sql.includes('SELECT a.stripe_test_session_id'))return args[0]===session?one({stripe_test_session_id:session,idempotency_key:key,id:invoice,plan_id:'pro',amount_cents:2900,currency:'usd'}):none();
  if(sql.includes('INSERT INTO commercial.stripe_test_payment_receipts')){
   assert.deepEqual(args,[invoice,session,'in_fixture','inpay_fixture','pi_fixture','evt_payment',2900,'usd','sub_fixture']);
   if(receipt)return none();
   receipt=args;return one({payment_intent_id:'pi_fixture'});
  }
  if(sql.includes('SELECT 1 FROM commercial.stripe_test_payment_receipts'))return receipt?one({}):none();
  assert.match(sql,/activate_stripe_test_receipt/);assert.deepEqual(args,[invoice]);
  if(down)throw Error('temporary fixture failure');
  if(!active&&!refunded){active=true;activations++;}
  return one({subscription_id:subscription});
 }}});
 const stripeRefund=createStripeRefundReceiver({enabled:true,secret,secretKey,fetcher,db:{async query(sql,args){
  assert.match(sql,/apply_stripe_test_refund/);
  assert.deepEqual(args,['re_fixture','pi_fixture','evt_refund',2900,'usd']);
  assert.ok(receipt);if(refunded)return one({action:'duplicate'});
  assert.ok(active);active=false;refunded=true;refunds++;return one({action:'refunded_test'});
 }}});
 const server=createSepoliaHttpServer({stripeCheckout,stripeRefund});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const send=async(path,event)=>{const body=JSON.stringify(event),ts=Math.floor(Date.now()/1000);return fetch(base+path,{method:'POST',body,headers:{'content-type':'application/json','stripe-signature':'t='+ts+',v1='+createHmac('sha256',secret).update(ts+'.').update(body).digest('hex')}});};
 assert.equal((await checkout({subject,planId:'pro',amountCents:2900,currency:'usd'})).id,session);
 const payment={id:'evt_payment',livemode:false,type:'checkout.session.completed',data:{object:{id:session,livemode:false,mode:'subscription',payment_status:'paid',amount_total:2900,currency:'usd',client_reference_id:invoice,metadata:{invoice_id:invoice,reservation_key:key,plan_id:'pro'},invoice:'in_fixture',subscription:'sub_fixture'}}};
 assert.equal((await send(stripeCheckoutPath,payment)).status,503);
 assert.ok(receipt);assert.equal(active,false);
 down=false;
 for(let n=0;n<2;n++)assert.equal((await send(stripeCheckoutPath,payment)).status,200);
 assert.equal(activations,1);assert.equal(active,true);
 const event={id:'evt_refund',livemode:false,type:'refund.updated',data:{object:refund}};
 for(const action of ['refunded_test','duplicate']){const r=await send(stripeRefundPath,event);assert.equal(r.status,200);assert.deepEqual(await r.json(),{action});}
 assert.equal(refunds,1);assert.equal(active,false);
});
