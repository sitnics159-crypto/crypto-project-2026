import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac} from 'node:crypto';
import {openCommercialTestLedger} from './commercial-test-ledger.mjs';
import {createTestCheckout,verifyTestWebhook} from './commercial-stripe-test.mjs';

const event={id:'evt_123',type:'checkout.session.completed',livemode:false,data:{object:{id:'cs_test_123',livemode:false,mode:'subscription',payment_status:'paid',client_reference_id:'order1',amount_total:1000,currency:'usd'}}};
test('ledger survives restart, rejects wrong amount and currency, deduplicates events and sessions',()=>{
 const dir=mkdtempSync(join(tmpdir(),'commercial-'));const path=join(dir,'ledger.sqlite');let ledger;
 try {
 ledger=openCommercialTestLedger(path);ledger.addOrder({id:'order1',amount:1000,currency:'usd'});ledger.bindSession('order1','cs_test_123');
 for(const patch of [{amount_total:1},{currency:'eur'},{payment_status:'unpaid'},{livemode:true},{id:'cs_test_other'}]) assert.equal(ledger.settleVerifiedEvent({...event,data:{object:{...event.data.object,...patch}}}),'rejected');
 assert.equal(ledger.isPaid('order1'),false);
 assert.equal(ledger.settleVerifiedEvent(event),'settled');
 ledger.close();ledger=openCommercialTestLedger(path);
 assert.equal(ledger.isPaid('order1'),true);
 assert.equal(ledger.settleVerifiedEvent(event),'duplicate');
 assert.equal(ledger.settleVerifiedEvent({...event,id:'evt_456'}),'duplicate');
 assert.throws(()=>ledger.addOrder({id:'order1',amount:2000,currency:'usd'}));
 ledger.addOrder({id:'order2',amount:1000,currency:'usd'});
 assert.throws(()=>ledger.bindSession('order2','cs_test_123'));
 }finally{ledger?.close();rmSync(dir,{recursive:true,force:true});}
});
test('webhook signature rejects tampering, stale timestamps and live mode',()=>{
 const secret='whsec_fixture',now=1700000000000;
 const sign=(raw,t)=>'t='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(raw).digest('hex');
 const raw=Buffer.from(JSON.stringify(event)),t=now/1000;
 assert.deepEqual(verifyTestWebhook(raw,sign(raw,t),secret,now),event);
 assert.throws(()=>verifyTestWebhook(Buffer.from('{}'),sign(raw,t),secret,now));
 assert.throws(()=>verifyTestWebhook(raw,sign(raw,t-301),secret,now));
 const live=Buffer.from(JSON.stringify({...event,livemode:true}));
 assert.throws(()=>verifyTestWebhook(live,sign(live,t),secret,now));
});
test('checkout is disabled by default, rejects live keys, uses stable idempotency key',async()=>{
 assert.throws(()=>createTestCheckout({secretKey:'sk_test_fixture'}));
 assert.throws(()=>createTestCheckout({enabled:true,secretKey:'sk_live_fixture'}));
 const keys=[];
 const checkout=createTestCheckout({enabled:true,secretKey:'sk_test_fixture',fetcher:async(url,opts)=>{keys.push(opts.headers['Idempotency-Key']);return {ok:true,json:async()=>({id:'cs_test_123',livemode:false,url:'https://checkout.stripe.com/test'})};}});
 await checkout({orderId:'order1',priceId:'price_123'});await checkout({orderId:'order1',priceId:'price_123'});
 assert.deepEqual(keys,['checkout-test-order1','checkout-test-order1']);
});
