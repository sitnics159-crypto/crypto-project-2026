import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import {matchStandaloneTestEvent,registerStandaloneTestEvent,createStandaloneTestReceiver} from './stripe-one-time-evidence.mjs';

const expected={sessionId:'cs_test_fixture',paymentIntentId:'pi_fixture'};
const secret='whsec_fixture';
const event={id:'evt_fixture',type:'checkout.session.completed',livemode:false,data:{object:{object:'checkout.session',id:expected.sessionId,payment_intent:expected.paymentIntentId,livemode:false,mode:'payment',status:'complete',payment_status:'paid',currency:'usd',amount_total:4900,metadata:{project:'crypto-project-2026',environment:'sandbox',purpose:'standalone_test_order_49_usd',ledger:'excluded'}}}};
const change=overrides=>({...event,data:{object:{...event.data.object,...overrides}}});
test('only the configured paid 49 USD standalone session matches',()=>{
 assert.equal(matchStandaloneTestEvent(event,expected),true);
 for(const o of [{mode:'subscription'},{payment_status:'unpaid'},{livemode:true},{amount_total:2900},{currency:'eur'},{id:'cs_test_other'},{payment_intent:'pi_other'},{metadata:{}}])assert.equal(matchStandaloneTestEvent(change(o),expected),false);
 assert.equal(matchStandaloneTestEvent({...event,livemode:true},expected),false);
});
test('unmatched evidence makes no database call',async()=>assert.equal(await registerStandaloneTestEvent({query:()=>assert.fail()},change({amount_total:1}),expected),'ignored'));
test('first delivery inserts only into sandbox evidence',async()=>{
 const db={query:async(sql,params)=>{assert.match(sql,/^INSERT INTO sandbox_evidence\.stripe_one_time_receipts/);assert.deepEqual(params,['evt_fixture','cs_test_fixture','pi_fixture']);return {rowCount:1};}};
 assert.equal(await registerStandaloneTestEvent(db,event,expected),'recorded');
});
test('duplicate receipt is idempotent; conflicting evidence rejected',async()=>{
 for(const mismatch of [false,true]){
  const db={query:async(sql)=>sql.startsWith('INSERT')?{rowCount:0}:{rowCount:1,rows:[{session_id:'cs_test_fixture',payment_intent_id:mismatch?'pi_other':'pi_fixture',amount_cents:4900,currency:'usd'}]}};
  if(mismatch)await assert.rejects(registerStandaloneTestEvent(db,event,expected));
  else assert.equal(await registerStandaloneTestEvent(db,event,expected),'duplicate');
 }
});
test('receiver checks Stripe signature before touching database',async()=>{
 const body=Buffer.from(JSON.stringify(event));const ts=Math.floor(Date.now()/1000);
 const signature='t='+ts+',v1='+createHmac('sha256',secret).update(ts+'.').update(body).digest('hex');
 let writes=0;
 const handler=createStandaloneTestReceiver({db:{query:async()=>{writes++;return {rowCount:1};}},secret,expected});
 async function call(sig){
  const req=Readable.from([body]);req.method='POST';req.headers={'stripe-signature':sig};
  let code,result;await handler(req,{writeHead(c){code=c;},end(t){result=JSON.parse(t);}});return {code,result};
 }
 assert.deepEqual(await call('invalid'),{code:400,result:{action:'invalid_signature'}});
 assert.equal(writes,0);
 assert.deepEqual(await call(signature),{code:200,result:{action:'recorded'}});
 assert.equal(writes,1);
});
