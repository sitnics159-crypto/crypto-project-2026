import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import pg from 'pg';
import {confirmSandboxPayment} from './sandbox-payment-confirmation.mjs';
const pool=new pg.Pool({host:'localhost',user:'test',password:'test',database:'commercial_restore'});
const key=randomBytes(32), user=randomUUID(), invoiceId=randomUUID(), reservationKey=randomUUID(), paymentId=randomUUID();
function signed(eventId,amountCents=999,reservation=reservationKey){
 const body=Buffer.from(JSON.stringify({type:'sandbox.payment.succeeded',eventId,paymentId,invoiceId,reservationKey:reservation,amountCents,currency:'USD'}));
 const timestamp=String(Math.floor(Date.now()/1000));
 return {body,timestamp,key,signature:createHmac('sha256',key).update('crypto-sandbox-webhook-v1.').update(timestamp).update('.').update(body).digest('hex')};
}
try{
 await pool.query("SELECT commercial.set_test_recovery_gate((SELECT checkpoint_sequence FROM commercial.test_recovery_gate WHERE singleton),ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id))");
 await pool.query('INSERT INTO commercial.users(id) VALUES($1)',[user]);
 await pool.query("INSERT INTO commercial.invoices(id,user_id,plan_id,amount_cents,currency,expires_at) VALUES($1,$2,'pro',999,'USD',now()+interval '1 day')",[invoiceId,user]);
 await pool.query("INSERT INTO commercial.checkout_attempts(invoice_id,provider,method,idempotency_key) VALUES($1,'stripe','card',$2)",[invoiceId,reservationKey]);
 const bad=signed(randomUUID());bad.signature='0'.repeat(64);
 assert.equal((await confirmSandboxPayment(pool,bad)).action,'rejected');
 assert.equal((await confirmSandboxPayment(pool,signed(randomUUID(),998))).action,'reconcile');
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[invoiceId])).rows[0].n,0);
 const before=(await pool.query("SELECT count(*)::int AS n FROM commercial.test_ledger WHERE kind='revenue'")).rows[0].n;
 const a=signed(randomUUID()),b=signed(randomUUID());
 const results=await Promise.all([confirmSandboxPayment(pool,a),confirmSandboxPayment(pool,b)]);
 assert.deepEqual(results.map(x=>x.action).sort(),['activated_sandbox','duplicate']);
 assert.equal((await confirmSandboxPayment(pool,a)).action,'duplicate');
 assert.equal((await confirmSandboxPayment(pool,signed(randomUUID(),999,randomUUID()))).action,'reconcile');
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM commercial.test_payments WHERE invoice_id=$1',[invoiceId])).rows[0].n,1);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM commercial.subscriptions WHERE user_id=$1 AND status='active'",[user])).rows[0].n,1);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM commercial.test_ledger WHERE kind='revenue'")).rows[0].n,before+1);
 assert.equal((await pool.query('SELECT status FROM commercial.checkout_attempts WHERE invoice_id=$1',[invoiceId])).rows[0].status,'paid');
 console.log('Signed payment concurrency and ledger integration passed');
}finally{await pool.end();}
