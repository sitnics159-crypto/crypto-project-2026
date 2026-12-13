import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import pg from 'pg';
import {confirmSandboxPayment} from './sandbox-payment-confirmation.mjs';
const url=process.env.CHECKOUT_RESTORE_DATABASE;
assert.ok(['postgres://test:test@127.0.0.1:5432/checkout_restore','postgres://test:test@127.0.0.1:5432/checkout_test'].includes(url));
const pool=new pg.Pool({connectionString:url,max:10,connectionTimeoutMillis:5000});
try{
 const q=await pool.query("SELECT p.invoice_id,c.idempotency_key,i.user_id,a.subscription_id FROM commercial.test_payments p JOIN commercial.checkout_attempts c ON c.invoice_id=p.invoice_id JOIN commercial.invoices i ON i.id=p.invoice_id JOIN commercial.test_activations a ON a.payment_id=p.id WHERE p.external_payment_id='full-chain-payment'");
 assert.equal(q.rowCount,1);
 const row=q.rows[0];
 const payload={eventId:'full-chain',paymentId:'full-chain-payment',type:'sandbox.payment.succeeded',invoiceId:row.invoice_id,reservationKey:row.idempotency_key,amountCents:999,currency:'USD'};
 const key=Buffer.alloc(32,7),timestamp='1796238000',now=Number(timestamp);
 const signed=p=>{const body=Buffer.from(JSON.stringify(p));return {body,key,timestamp,now,signature:createHmac('sha256',key).update('crypto-sandbox-webhook-v1.').update(timestamp).update('.').update(body).digest('hex')};};
 assert.equal((await confirmSandboxPayment(pool,signed(payload))).action,'duplicate');
 const results=await Promise.all(Array.from({length:10},(_,i)=>confirmSandboxPayment(pool,signed({...payload,eventId:'restored-replay-'+i}))));
 assert.ok(results.every(r=>r.action==='duplicate'));
 assert.equal((await confirmSandboxPayment(pool,signed({...payload,eventId:'restored-wrong-amount',amountCents:998}))).action,'reconcile');
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[row.invoice_id])).rows[0].n,1);
 assert.deepEqual((await pool.query('SELECT subscription_id FROM commercial.test_activations WHERE invoice_id=$1',[row.invoice_id])).rows,[{subscription_id:row.subscription_id}]);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1',[row.user_id])).rows[0].n,1);
 assert.deepEqual((await pool.query('SELECT count(*)::int AS n,sum(l.amount_cents)::text AS total FROM commercial.test_ledger l JOIN commercial.test_payments p ON p.id=l.payment_id WHERE p.invoice_id=$1',[row.invoice_id])).rows[0],{n:1,total:'999'});
}finally{await pool.end();}
