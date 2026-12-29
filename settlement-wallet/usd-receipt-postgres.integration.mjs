import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import pg from 'pg';
import { canonicalUsdReceipt } from './usd-receipt-verifier.mjs';
import { createUsdReceiptReconciliation } from './usd-receipt-reconciliation.mjs';

// This script may only connect to the disposable loopback CI service.
// It never reads a production URL or a user credential.
if (process.env.USD_RECEIPT_DISPOSABLE_CI !== 'yes' || process.env.CI !== 'true')
  throw Error('Disposable CI PostgreSQL required');
const common={host:'127.0.0.1',port:5432,database:'usd_receipt_ci',password:'disposable_ci_only',ssl:false};
const admin=new pg.Pool({...common,user:'postgres',max:1});
const app=new pg.Pool({...common,user:'usd_receipt_ci_app',max:8});
async function withTransaction(fn) {
  const client=await app.connect();
  try { await client.query('BEGIN'); const result=await fn(client); await client.query('COMMIT'); return result; }
  catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
}
const pair=generateKeyPairSync('ed25519'),doc=Buffer.from('Synthetic CI fixture, not a financial receipt');
const issuer={issuer:'ci_issuer',ownerId:'ci_owner',recipientRef:'ci_recipient',publicKeyPem:pair.publicKey.export({type:'spki',format:'pem'})};
const now=()=>Date.parse('2026-02-02T00:00:00.000Z');
const attestation={format:'cryptos-usd-receipt-v1',issuer:issuer.issuer,recipientRef:issuer.recipientRef,
 receiptId:'ci_receipt',currency:'USD',amountMinor:'1000',direction:'credit',environment:'live',
 settlement:'settled',settledAt:'2026-02-01T00:00:00.000Z',documentSha256:createHash('sha256').update(doc).digest('hex')};
const input=(patch={})=>{const a={...attestation,...patch};return {ownerId:issuer.ownerId,attestation:a,
 signature:sign(null,canonicalUsdReceipt(a),pair.privateKey).toString('base64url'),document:doc};};

test('Actual disposable PostgreSQL: migration, least privilege, concurrency, replay and owner isolation',async t=>{
 try {
  const identity=await admin.query('SELECT current_database() AS db');
  assert.equal(identity.rows[0].db,'usd_receipt_ci');
  await admin.query('CREATE SCHEMA personal_wallet; REVOKE ALL ON SCHEMA personal_wallet FROM PUBLIC;');
  await admin.query(await readFile(new URL('./usd-receipt-evidence-v1.sql',import.meta.url),'utf8'));
  await admin.query("CREATE ROLE usd_receipt_ci_app LOGIN PASSWORD 'disposable_ci_only'; GRANT USAGE ON SCHEMA personal_wallet TO usd_receipt_ci_app; GRANT SELECT, INSERT ON personal_wallet.usd_receipt_evidence TO usd_receipt_ci_app;");
  const service=createUsdReceiptReconciliation({withTransaction,trustedIssuers:[issuer],now});
  await t.test('8 parallel copies of one signed receipt create one row',async()=>{
   const r=await Promise.all(Array.from({length:8},()=>service.record(input())));
   assert.equal(r.filter(x=>x.recorded).length,1);
   assert.equal(r.filter(x=>x.status==='evidence_already_recorded_review_required').length,7);
   assert.ok(r.every(x=>!x.contributesToBalance&&!x.transfersEnabled&&!x.paymentsEnabled));
  });
  await t.test('altered signed amount for same receipt is conflict; wrong owner and unsigned evidence rejected',async()=>{
   assert.equal((await service.record(input({amountMinor:'1001'}))).status,'evidence_conflict');
   assert.equal((await service.record({...input(),ownerId:'different_owner'})).status,'evidence_rejected');
   assert.equal((await service.record({...input(),signature:'invalid'})).status,'evidence_rejected');
   assert.equal((await service.record(input({receiptId:'ci_receipt_2',amountMinor:'123'}))).recorded,true);
  });
  await t.test('database totals are owner-scoped review evidence, not balance',async()=>{
   const a=await service.readEvidenceSummary(issuer.ownerId), b=await service.readEvidenceSummary('different_owner');
   assert.equal(a.recordCount,'2');assert.equal(a.reviewRequiredEvidenceMinor,'1123');
   assert.equal(b.recordCount,'0');assert.equal(b.reviewRequiredEvidenceMinor,'0');
   assert.equal(a.contributesToBalance,false);
   const row=await admin.query('SELECT count(*)::text AS n FROM personal_wallet.usd_receipt_evidence');
   assert.equal(row.rows[0].n,'2');
  });
  await t.test('application role has no update/delete/truncate privilege',async()=>{
   const q=await app.query("SELECT has_table_privilege(current_user,'personal_wallet.usd_receipt_evidence','UPDATE') AS upd, has_table_privilege(current_user,'personal_wallet.usd_receipt_evidence','DELETE') AS del, has_table_privilege(current_user,'personal_wallet.usd_receipt_evidence','TRUNCATE') AS tr");
   assert.deepEqual(q.rows[0],{upd:false,del:false,tr:false});
   await assert.rejects(app.query("UPDATE personal_wallet.usd_receipt_evidence SET amount_minor=99999"),{code:'42501'});
  });
  await t.test('Read-only API role: minimal column privileges, real PostgreSQL summary, no writes or private digest access',async()=>{
   await admin.query("CREATE ROLE usd_receipt_ci_reader LOGIN PASSWORD 'disposable_ci_only'; GRANT USAGE ON SCHEMA personal_wallet TO usd_receipt_ci_reader; GRANT SELECT (owner_id, amount_minor) ON personal_wallet.usd_receipt_evidence TO usd_receipt_ci_reader;");
   const reader=new pg.Pool({...common,user:'usd_receipt_ci_reader',max:1});
   try{
    const readService=createUsdReceiptReconciliation({withTransaction:fn=>fn(reader)});
    const a=await readService.readEvidenceSummary(issuer.ownerId),b=await readService.readEvidenceSummary('different_owner');
    assert.equal(a.status,'evidence_review_only');assert.equal(a.recordCount,'2');assert.equal(a.reviewRequiredEvidenceMinor,'1123');
    assert.equal(b.recordCount,'0');assert.equal(a.contributesToBalance,false);
    await assert.rejects(reader.query('SELECT attestation_digest FROM personal_wallet.usd_receipt_evidence'),{code:'42501'});
    await assert.rejects(reader.query('UPDATE personal_wallet.usd_receipt_evidence SET amount_minor=99999'),{code:'42501'});
    await assert.rejects(reader.query('DELETE FROM personal_wallet.usd_receipt_evidence'),{code:'42501'});
    await assert.rejects(reader.query("INSERT INTO personal_wallet.usd_receipt_evidence (owner_id,amount_minor) VALUES ('fixture',1)"),{code:'42501'});
   }finally{await reader.end();}
  });
 } finally {await app.end();await admin.end();}
});
