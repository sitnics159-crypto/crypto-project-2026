import assert from 'node:assert/strict';
import pg from 'pg';
const url=process.env.CHECKOUT_RESTORE_DATABASE;
assert.ok(['postgres://test:test@127.0.0.1:5432/checkout_test','postgres://test:test@127.0.0.1:5432/checkout_restore'].includes(url));
const pool=new pg.Pool({connectionString:url});
const sql=`SELECT p.id FROM commercial.test_payments p
LEFT JOIN commercial.test_activations a ON a.payment_id=p.id
LEFT JOIN commercial.invoices i ON i.id=p.invoice_id
LEFT JOIN commercial.subscriptions s ON s.id=a.subscription_id
LEFT JOIN commercial.test_ledger l ON l.payment_id=p.id
LEFT JOIN commercial.checkout_attempts c ON c.invoice_id=p.invoice_id
WHERE p.external_payment_id IS NULL OR a.payment_id IS NULL
OR a.invoice_id IS DISTINCT FROM p.invoice_id OR i.status IS DISTINCT FROM 'paid'
OR p.amount_cents IS DISTINCT FROM i.amount_cents OR p.currency IS DISTINCT FROM i.currency
OR s.user_id IS DISTINCT FROM i.user_id OR s.plan_id IS DISTINCT FROM i.plan_id
OR l.amount_cents IS DISTINCT FROM p.amount_cents OR l.currency IS DISTINCT FROM p.currency
OR l.kind IS DISTINCT FROM 'revenue'
OR (c.status='paid' AND c.provider_payment_id IS DISTINCT FROM p.external_payment_id)
UNION SELECT i.id FROM commercial.invoices i WHERE i.status='paid' AND NOT EXISTS
(SELECT 1 FROM commercial.test_activations a WHERE a.invoice_id=i.id)
UNION SELECT c.invoice_id FROM commercial.checkout_attempts c WHERE c.status='paid' AND NOT EXISTS
(SELECT 1 FROM commercial.test_payments p JOIN commercial.test_activations a ON a.payment_id=p.id WHERE p.invoice_id=c.invoice_id AND p.external_payment_id=c.provider_payment_id)`;
const c=await pool.connect();
try {
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
 const baseline=(await c.query(sql)).rows;
 assert.deepEqual(baseline,[]);
 const p=(await c.query("SELECT id,invoice_id FROM commercial.test_payments WHERE external_payment_id='full-chain-payment'")).rows[0];
 assert.ok(p);
 await c.query("UPDATE commercial.invoices SET amount_cents=amount_cents+1 WHERE id=$1",[p.invoice_id]);
 assert.ok((await c.query(sql)).rows.some(r=>r.id===p.id));
 await c.query('ROLLBACK');
 assert.deepEqual((await c.query(sql)).rows,[]);
}finally{await c.query('ROLLBACK');c.release();await pool.end();}
