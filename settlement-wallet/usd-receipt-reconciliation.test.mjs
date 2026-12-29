import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {canonicalUsdReceipt} from './usd-receipt-verifier.mjs';
import {createUsdReceiptReconciliation} from './usd-receipt-reconciliation.mjs';

const pair=generateKeyPairSync('ed25519');
const doc=Buffer.from('fictional test receipt; no actual financial transaction');
const now=()=>Date.parse('2026-02-02T00:00:00.000Z');
const issuer={issuer:'fixture_issuer',ownerId:'fixture_owner',recipientRef:'fixture_recipient',publicKeyPem:pair.publicKey.export({type:'spki',format:'pem'})};
const base={format:'cryptos-usd-receipt-v1',issuer:issuer.issuer,recipientRef:issuer.recipientRef,receiptId:'fixture_1',currency:'USD',amountMinor:'1000',direction:'credit',environment:'live',settlement:'settled',settledAt:'2026-02-01T00:00:00.000Z',documentSha256:createHash('sha256').update(doc).digest('hex')};
const evidence=(patch={})=>{
 const attestation={...base,...patch};
 return {ownerId:issuer.ownerId,attestation,signature:sign(null,canonicalUsdReceipt(attestation),pair.privateKey).toString('base64url'),document:doc};
};
// Fake SQL adapter for unit testing only. This is not a real database or payment.
function fixture(){
 const rows=new Map(), calls=[];
 const db={async query(sql,params){
  calls.push({sql,params});
  if(sql.startsWith('INSERT')){
   assert.match(sql,/ON CONFLICT \(reconciliation_key\) DO NOTHING/);
   const [key]=params;
   if(rows.has(key))return {rowCount:0,rows:[]};
   rows.set(key,[...params]);return {rowCount:1,rows:[{reconciliation_key:key}]};
  }
  if(sql.startsWith('SELECT reconciliation_key')){
   const found=rows.get(params[0]);
   return found?.every((x,i)=>x===params[i])?{rowCount:1,rows:[{reconciliation_key:params[0]}]}:{rowCount:0,rows:[]};
  }
  assert.match(sql,/WHERE owner_id=\$1/);
  const found=[...rows.values()].filter(row=>row[1]===params[0]);
  return {rowCount:1,rows:[{record_count:String(found.length),review_required_minor:String(found.reduce((n,row)=>n+BigInt(row[3]),0n))}]};
 }};
 const service=createUsdReceiptReconciliation({withTransaction:fn=>fn(db),trustedIssuers:[issuer],now});
 return {service,rows,calls};
}
test('signed settled evidence recorded once, exact replay never adds another record',async()=>{
 const {service,rows}=fixture(), input=evidence();
 const first=await service.record(input),again=await service.record(input);
 assert.equal(first.status,'evidence_recorded_review_required');assert.equal(first.recorded,true);
 assert.equal(again.status,'evidence_already_recorded_review_required');assert.equal(again.recorded,false);
 assert.equal(rows.size,1);assert.equal(first.contributesToBalance,false);
 assert.equal(first.paymentsEnabled,false);assert.equal(first.transfersEnabled,false);
});
test('same issuer receipt ID with altered signed amount is a conflict',async()=>{
 const {service,rows}=fixture();
 await service.record(evidence());
 assert.equal((await service.record(evidence({amountMinor:'1100'}))).status,'evidence_conflict');
 assert.equal(rows.size,1);
});
test('auth owner, signature, document and currency failures never touch database',async()=>{
 const {service,calls}=fixture(),input=evidence();
 for(const x of [{...input,ownerId:'wrong'},{...input,ownerId:''},{...input,signature:'bad'},{...input,document:Buffer.from('changed')},{...input,attestation:{...input.attestation,currency:'USDT'}},{...input,attestation:{...input.attestation,environment:'sandbox'}},{...input,attestation:{...input.attestation,settlement:'pending'}}]){
  assert.equal((await service.record(x)).recorded,false);
 }
 assert.equal(calls.length,0);
});
test('unconfigured trusted issuer never touches DB',async()=>{
 const service=createUsdReceiptReconciliation({withTransaction:()=>assert.fail('unexpected DB operation'),now});
 assert.equal((await service.record(evidence())).status,'evidence_rejected');
});
test('owner-specific summary is review-only, not a cash balance',async()=>{
 const {service}=fixture();
 await service.record(evidence());await service.record(evidence({receiptId:'fixture_2',amountMinor:'123'}));
 const a=await service.readEvidenceSummary(issuer.ownerId);
 assert.equal(a.recordCount,'2');assert.equal(a.reviewRequiredEvidenceMinor,'1123');assert.equal(a.contributesToBalance,false);
 const b=await service.readEvidenceSummary('different_owner');
 assert.equal(b.recordCount,'0');assert.equal(b.reviewRequiredEvidenceMinor,'0');
 assert.equal((await service.readEvidenceSummary('')).reviewRequiredEvidenceMinor,null);
});
test('database failure is unavailable rather than false success or zero',async()=>{
 const service=createUsdReceiptReconciliation({withTransaction:async()=>{throw Error('private connection detail')},trustedIssuers:[issuer],now});
 const a=await service.record(evidence()),b=await service.readEvidenceSummary(issuer.ownerId);
 assert.equal(a.status,'storage_unavailable');assert.equal(a.recorded,false);
 assert.equal(b.recordCount,null);assert.equal(b.reviewRequiredEvidenceMinor,null);
 assert.doesNotMatch(JSON.stringify([a,b]),/private connection/);
});
test('unexpected DB reply is not accepted as stored evidence',async()=>{
 const service=createUsdReceiptReconciliation({withTransaction:fn=>fn({query:async()=>({rowCount:1,rows:[{reconciliation_key:'wrong'}]})}),trustedIssuers:[issuer],now});
 assert.equal((await service.record(evidence())).status,'storage_unavailable');
});
