import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify} from 'node:crypto';
import pg from 'pg';
const source=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_restore'});
const restored=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_stale'});
try {
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const q=await source.query("SELECT invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency FROM commercial.test_payments WHERE external_payment_id='stale-payment'");
 assert.equal(q.rowCount,1);
 const receipt=q.rows[0];
 const checkpoint=(await source.query("SELECT checkpoint_sequence,ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id) AS revoked FROM commercial.test_recovery_gate WHERE singleton")).rows[0];
 const evidence={...receipt,...checkpoint};
 const encode=e=>Buffer.from('crypto-recovery-gate-test-v1:'+JSON.stringify([e.invoice_id,e.provider,e.external_event_id,e.external_payment_id,e.amount_cents,e.currency,e.checkpoint_sequence,e.revoked]));
 const signature=sign(null,encode(evidence),privateKey);
 async function authorize(e,s){
  if(!verify(null,encode(e),publicKey,s))return false;
  const db=await restored.connect();
  try {
   await db.query('BEGIN');
   const i=await db.query("SELECT amount_cents,currency,status FROM commercial.invoices WHERE id=$1 FOR UPDATE",[e.invoice_id]);
   assert.deepEqual(i.rows,[{amount_cents:e.amount_cents,currency:e.currency,status:'pending'}]);
   assert.equal(e.provider,'sandbox');
   const gate=await db.query('SELECT commercial.set_test_recovery_gate($1,$2::uuid[]) AS ok',[e.checkpoint_sequence,e.revoked]);
   assert.equal(gate.rows[0].ok,true);
   await db.query('COMMIT');
   return true;
  }catch(err){await db.query('ROLLBACK');throw err;}finally{db.release();}
 }
 for(const change of [{amount_cents:998},{external_payment_id:'fake'},{checkpoint_sequence:'999999999'},{revoked:['00000000-0000-4000-8000-000000000001']}]){
  assert.equal(await authorize({...evidence,...change},signature),false);
  assert.equal((await restored.query('SELECT count(*)::int AS n FROM commercial.test_recovery_gate')).rows[0].n,0);
 }
 const forged=Buffer.from(signature);forged[0]^=1;
 assert.equal(await authorize(evidence,forged),false);
 assert.equal((await restored.query('SELECT count(*)::int AS n FROM commercial.test_recovery_gate')).rows[0].n,0);
 assert.equal(await authorize(evidence,signature),true);
}finally{await Promise.all([source.end(),restored.end()]);}
