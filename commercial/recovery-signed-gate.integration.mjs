import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify,randomUUID} from 'node:crypto';
import pg from 'pg';
const source=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_restore'});
const restored=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_stale'});
try {
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const q=await source.query("SELECT invoice_id,provider,external_event_id,external_payment_id,amount_cents,currency FROM commercial.test_payments WHERE external_payment_id='stale-payment'");
 assert.equal(q.rowCount,1);
 const receipt=q.rows[0];
 const checkpoint=(await source.query("SELECT checkpoint_sequence,ARRAY(SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id) AS revoked FROM commercial.test_recovery_gate WHERE singleton")).rows[0];
 const target=(await restored.query('SELECT current_database() AS name,pg_postmaster_start_time()::text AS started')).rows[0];
 const now=Date.now();
 const evidence={...receipt,...checkpoint,target:target.name,started:target.started,nonce:randomUUID(),issued:now,expires:now+60000};
 await restored.query('CREATE TABLE commercial.test_recovery_consumed_nonces (nonce uuid PRIMARY KEY, consumed_at timestamptz NOT NULL DEFAULT clock_timestamp())');
 await source.query('CREATE TABLE commercial.test_external_recovery_nonces (nonce uuid PRIMARY KEY)');
 const encode=e=>Buffer.from('crypto-recovery-gate-test-v2:'+JSON.stringify([e.invoice_id,e.provider,e.external_event_id,e.external_payment_id,e.amount_cents,e.currency,e.checkpoint_sequence,e.revoked,e.target,e.started,e.nonce,e.issued,e.expires]));
 const signature=sign(null,encode(evidence),privateKey);
 async function authorize(e,s,journal=source){
  if(!verify(null,encode(e),publicKey,s))return false;
  const time=Date.now();
  if(e.target!==target.name||e.started!==target.started||!Number.isSafeInteger(e.issued)||!Number.isSafeInteger(e.expires)||e.issued>time||e.expires<=time||e.expires-e.issued>60000)return false;
  let external;
  try {external=await journal.query('INSERT INTO commercial.test_external_recovery_nonces(nonce) VALUES($1) ON CONFLICT DO NOTHING RETURNING nonce',[e.nonce]);}
  catch {await restored.query('SELECT commercial.block_test_finance()');return false;}
  if(external.rowCount!==1)return false;
  const db=await restored.connect();
  try {
   await db.query('BEGIN');
   const claimed=await db.query('INSERT INTO commercial.test_recovery_consumed_nonces(nonce) VALUES($1) ON CONFLICT DO NOTHING RETURNING nonce',[e.nonce]);
   if(claimed.rowCount!==1){await db.query('ROLLBACK');return false;}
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
 for(const change of [{target:'wrong-database'},{started:'wrong-server'},{issued:now-120000,expires:now-60000},{issued:now+60000,expires:now+120000}]){
  const invalid={...evidence,...change};
  assert.equal(await authorize(invalid,sign(null,encode(invalid),privateKey)),false);
 }
 assert.equal((await restored.query('SELECT count(*)::int AS n FROM commercial.test_recovery_gate')).rows[0].n,0);
 assert.equal(await authorize(evidence,signature),true);
 await restored.query('SELECT commercial.block_test_finance()');
 await restored.query('DELETE FROM commercial.test_recovery_consumed_nonces WHERE nonce=$1',[evidence.nonce]);
 assert.equal(await authorize(evidence,signature),false);
 assert.equal((await restored.query('SELECT count(*)::int AS n FROM commercial.test_recovery_consumed_nonces')).rows[0].n,0);
 await restored.query('INSERT INTO commercial.test_recovery_consumed_nonces(nonce) SELECT $1::uuid',[evidence.nonce]);
 assert.equal((await restored.query("SELECT verified_until='-infinity'::timestamptz AS closed FROM commercial.test_recovery_gate WHERE singleton")).rows[0].closed,true);
 const fresh={...evidence,nonce:randomUUID(),issued:Date.now(),expires:Date.now()+59000};
 const freshSignature=sign(null,encode(fresh),privateKey);
 const concurrent=await Promise.all([authorize(fresh,freshSignature),authorize(fresh,freshSignature)]);
 assert.deepEqual(concurrent.sort(),[false,true]);
 const unavailable=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:1/commercial_restore',connectionTimeoutMillis:1000});
 const denied={...evidence,nonce:randomUUID(),issued:Date.now(),expires:Date.now()+59000};
 try{
  assert.equal(await authorize(denied,sign(null,encode(denied),privateKey),unavailable),false);
  assert.equal((await restored.query("SELECT verified_until='-infinity'::timestamptz AS closed FROM commercial.test_recovery_gate WHERE singleton")).rows[0].closed,true);
  assert.equal((await restored.query('SELECT count(*)::int AS n FROM commercial.test_recovery_consumed_nonces WHERE nonce=$1',[denied.nonce])).rows[0].n,0);
 }finally{await unavailable.end();}
 // Restored connectivity alone must not reopen the gate.
 assert.equal((await source.query('SELECT 1 AS ok')).rows[0].ok,1);
 const closed=async()=>assert.equal((await restored.query("SELECT verified_until='-infinity'::timestamptz AS closed FROM commercial.test_recovery_gate WHERE singleton")).rows[0].closed,true);
 await closed();
 assert.equal(await authorize(fresh,freshSignature),false);
 await closed();
 const renewed={...evidence,nonce:randomUUID(),issued:Date.now(),expires:Date.now()+59000};
 const renewedSignature=sign(null,encode(renewed),privateKey);
 const damaged=Buffer.from(renewedSignature);damaged[0]^=1;
 assert.equal(await authorize(renewed,damaged),false);
 await closed();
 assert.equal(await authorize(renewed,renewedSignature),true);
 assert.equal((await restored.query("SELECT verified_until>clock_timestamp() AS opened FROM commercial.test_recovery_gate WHERE singleton")).rows[0].opened,true);
 const independent=new pg.Pool({connectionString:'postgres://test:test@127.0.0.1:5432/commercial_stale'});
 try{
  assert.equal((await independent.query('SELECT count(*)::int AS n FROM commercial.test_recovery_consumed_nonces')).rows[0].n,3);
  assert.equal((await independent.query('INSERT INTO commercial.test_recovery_consumed_nonces(nonce) VALUES($1) ON CONFLICT DO NOTHING RETURNING nonce',[fresh.nonce])).rowCount,0);
 }finally{await independent.end();}
}finally{await Promise.all([source.end(),restored.end()]);}
