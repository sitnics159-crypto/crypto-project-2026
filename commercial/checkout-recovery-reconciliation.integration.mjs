import assert from 'node:assert/strict';
import pg from 'pg';
const url=process.env.CHECKOUT_RESTORE_DATABASE;
assert.ok(['postgres://test:test@127.0.0.1:5432/checkout_test','postgres://test:test@127.0.0.1:5432/checkout_restore'].includes(url));
const pool=new pg.Pool({connectionString:url});
import {reconciliationSql as sql,assertSandboxReconciled} from './sandbox-reconciliation.mjs';
const c=await pool.connect();
try {
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
 const baseline=(await c.query(sql)).rows;
 assert.deepEqual(baseline,[]);
 const p=(await c.query("SELECT id,invoice_id FROM commercial.test_payments WHERE external_payment_id='full-chain-payment'")).rows[0];
 assert.ok(p);
 await c.query("UPDATE commercial.invoices SET amount_cents=amount_cents+1 WHERE id=$1",[p.invoice_id]);
 assert.ok((await c.query(sql)).rows.some(r=>r.id===p.id));
 await assert.rejects(()=>assertSandboxReconciled(c),/sandbox financial reconciliation failed/);
 await c.query('ROLLBACK');
 assert.deepEqual((await c.query(sql)).rows,[]);
 await assertSandboxReconciled(c);
}finally{await c.query('ROLLBACK');c.release();await pool.end();}
