import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify} from 'node:crypto';
import test from 'node:test';
test('signed recovery evidence integration', {skip:process.env.RECOVERY_EVIDENCE_TEST!=='1'}, async()=>{
const {default:pg}=await import('pg');
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const source=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_restore'});
const restored=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_stale'});
try {
 const q=await source.query("SELECT invoice_id,provider,external_payment_id,amount_cents,currency FROM commercial.test_payments WHERE external_payment_id='stale-payment'");
 assert.equal(q.rowCount,1);
 const receipt=q.rows[0];
 const encode=r=>Buffer.from('crypto-recovery-test-v1:'+JSON.stringify([r.invoice_id,r.provider,r.external_payment_id,r.amount_cents,r.currency]));
 const signature=sign(null,encode(receipt),privateKey);
 assert.ok(verify(null,encode(receipt),publicKey,signature));
 for(const changed of [{amount_cents:998},{currency:'EUR'},{invoice_id:'00000000-0000-4000-8000-000000000283'},{external_payment_id:'forged-payment'},{provider:'forged'}]){
  assert.equal(verify(null,encode({...receipt,...changed}),publicKey,signature),false);
 }
 const forged=Buffer.from(signature);forged[0]^=1;
 assert.equal(verify(null,encode(receipt),publicKey,forged),false);
 const other=generateKeyPairSync('ed25519');
 assert.equal(verify(null,encode(receipt),other.publicKey,signature),false);
 const recovered=await restored.query("SELECT invoice_id,provider,external_payment_id,amount_cents,currency FROM commercial.test_payments WHERE external_payment_id='stale-payment'");
 assert.deepEqual(recovered.rows,[receipt]);
} finally {await Promise.all([source.end(),restored.end()]);}

});
