import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHmac} from 'node:crypto';
import {createSepoliaHttpServer} from './sepolia-http.mjs';
import {createStripeRefundReceiver,stripeRefundPath} from './stripe-refund-http.mjs';
const secret='whsec_fixture',secretKey='sk_test_fixture';
const refund={object:'refund',id:'re_fixture',payment_intent:'pi_fixture',charge:'ch_fixture',status:'succeeded',currency:'usd',amount:2900};
const charge={object:'charge',id:'ch_fixture',payment_intent:'pi_fixture',livemode:false,currency:'usd',paid:true,refunded:true,amount:2900,amount_refunded:2900};
async function setup(t,enabled=true){
 const calls=[];
 const stripeRefund=createStripeRefundReceiver({enabled,secret,secretKey,
  fetcher:async url=>({ok:true,json:async()=>url.endsWith('/re_fixture')?refund:charge}),
  db:{query:async(sql,args)=>{calls.push(args);return {rowCount:1,rows:[{action:calls.length===1?'refunded_test':'duplicate'}]};}}
 });
 const server=createSepoliaHttpServer({stripeRefund});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url='http://127.0.0.1:'+server.address().port+stripeRefundPath;
 return {url,calls};
}
function signed(eventPatch={}){
 const body=JSON.stringify({id:'evt_fixture',livemode:false,type:'refund.updated',data:{object:refund},...eventPatch});
 const now=Math.floor(Date.now()/1000);
 return {method:'POST',body,headers:{'content-type':'application/json','stripe-signature':'t='+now+',v1='+createHmac('sha256',secret).update(now+'.').update(body).digest('hex')}};
}
test('refund HTTP route is absent by default',async t=>{
 const {url,calls}=await setup(t,false);
 assert.equal((await fetch(url,signed())).status,404);
 assert.equal(calls.length,0);
});
test('signed sandbox refund and duplicate return success',async t=>{
 const {url,calls}=await setup(t);
 for(const action of ['refunded_test','duplicate']){
  const r=await fetch(url,signed());assert.equal(r.status,200);
  assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{action});
 }
 assert.equal(calls.length,2);
});
test('rejects live events, malformed signatures, methods, media and oversized body',async t=>{
 const {url,calls}=await setup(t);
 assert.equal((await fetch(url)).status,405);
 assert.equal((await fetch(url+'?extra=1',signed())).status,404);
 assert.equal((await fetch(url,signed({livemode:true}))).status,400);
 const invalid=signed();invalid.headers['stripe-signature']='invalid';
 assert.equal((await fetch(url,invalid)).status,400);
 const wrong=signed();wrong.headers['content-type']='text/plain';
 assert.equal((await fetch(url,wrong)).status,415);
 const big=signed();big.body='x'.repeat(262145);
 assert.equal((await fetch(url,big)).status,413);
 assert.equal(calls.length,0);
});
