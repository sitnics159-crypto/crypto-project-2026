import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchPayment} from './payment-match.mjs';
const invoice={id:'i1',status:'pending',currency:'USD',amountCents:999,expiresAtMs:2000};
const payment={invoiceId:'i1',provider:'sandbox',currency:'USD',amountCents:999};
test('exact, under and overpayment for paid tariffs',()=>{
 for(const amountCents of [999,4900]){
 const i={...invoice,amountCents};
 for(const [delta,result] of [[-1,'underpaid'],[0,'amount_matched'],[1,'overpaid']])
 assert.equal(matchPayment(i,{...payment,amountCents:amountCents+delta},1000),result);
 }
});
test('invalid amounts denied',()=>{
 for(const amountCents of [0,-1,9.99,NaN,Infinity,'999',Number.MAX_SAFE_INTEGER+1])
 assert.equal(matchPayment(invoice,{...payment,amountCents},1000),'invalid_amount');
});
test('invoice identity, currency, status, expiry and sandbox constraints',()=>{
 assert.equal(matchPayment(invoice,{...payment,invoiceId:'other'},1000),'invalid_invoice');
 assert.equal(matchPayment(invoice,{...payment,currency:'EUR'},1000),'currency_mismatch');
 assert.equal(matchPayment({...invoice,status:'paid'},payment,1000),'invoice_closed');
 assert.equal(matchPayment(invoice,payment,2000),'invoice_expired');
 assert.equal(matchPayment(invoice,{...payment,provider:'live'},1000),'invalid_provider');
});
