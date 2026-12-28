import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {canonicalUsdReceipt,createUsdReceiptVerifier,receiptVerificationReadiness} from './usd-receipt-verifier.mjs';
const pair=generateKeyPairSync('ed25519'),document=Buffer.from('fictional test document, not financial evidence');
const now=()=>Date.parse('2026-02-02T00:00:00.000Z');
const issuer={issuer:'fixture_issuer',ownerId:'fixture_owner',recipientRef:'fixture_recipient',publicKeyPem:pair.publicKey.export({type:'spki',format:'pem'})};
const attestation={format:'cryptos-usd-receipt-v1',issuer:issuer.issuer,receiptId:'fixture_receipt',recipientRef:issuer.recipientRef,currency:'USD',amountMinor:'4900',direction:'credit',environment:'live',settlement:'settled',settledAt:'2026-02-01T00:00:00.000Z',documentSha256:createHash('sha256').update(document).digest('hex')};
const signature=sign(null,canonicalUsdReceipt(attestation),pair.privateKey).toString('base64url');
const input={ownerId:issuer.ownerId,attestation,signature,document};
const service=createUsdReceiptVerifier({trustedIssuers:[issuer],now});
test('trusted issuer and exact document bytes verify but never credit funds',()=>{
 const r=service.verify(input);assert.equal(r.status,'issuer_signature_verified_review_required');
 assert.equal(r.issuerSignatureVerified,true);assert.equal(r.documentHashVerified,true);
 assert.equal(r.contributesToBalance,false);assert.equal(r.durableReconciliationRequired,true);
 assert.equal(r.amountMinor,'4900');assert.equal(r.paymentsEnabled,false);assert.equal(r.transfersEnabled,false);
 assert.equal(service.verify(input).reconciliationKey,r.reconciliationKey);
});
test('unsigned or modified data, wrong key, owner, recipient or document are rejected',()=>{
 const other=generateKeyPairSync('ed25519');
 for(const x of [{...input,signature:''},{...input,signature:sign(null,canonicalUsdReceipt(attestation),other.privateKey).toString('base64url')},{...input,ownerId:'other'},{...input,document:Buffer.from('changed')},{...input,attestation:{...attestation,amountMinor:'9999'}},{...input,attestation:{...attestation,recipientRef:'other'}},{...input,attestation:{...attestation,issuer:'other'}}]){
  const r=service.verify(x);assert.equal(r.issuerSignatureVerified,false);assert.equal(r.contributesToBalance,false);
 }
});
test('reject test, pending, debit, stablecoin, invalid amount or extra fields even before signature',()=>{
 for(const patch of [{environment:'sandbox'},{settlement:'pending'},{direction:'debit'},{currency:'USDC'},{amountMinor:'0'},{amountMinor:'1e4'},{amountMinor:'-1'},{unknown:true},{settledAt:'bad'}]){
  assert.equal(service.verify({...input,attestation:{...attestation,...patch}}).issuerSignatureVerified,false);
 }
});
test('future timestamps fail even if signed; no configured trust means no verification',()=>{
 const future={...attestation,settledAt:'2027-01-01T00:00:00.000Z'};
 assert.equal(service.verify({...input,attestation:future,signature:sign(null,canonicalUsdReceipt(future),pair.privateKey).toString('base64url')}).issuerSignatureVerified,false);
 assert.equal(createUsdReceiptVerifier({now}).verify(input).issuerSignatureVerified,false);
 assert.equal(receiptVerificationReadiness().liveVerificationEnabled,false);
});
test('issuer config requires unique Ed25519 public key',()=>{
 assert.throws(()=>createUsdReceiptVerifier({trustedIssuers:[issuer,issuer]}));
 assert.throws(()=>createUsdReceiptVerifier({trustedIssuers:[{...issuer,publicKeyPem:pair.privateKey.export({type:'pkcs8',format:'pem'})}]}));
 const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 assert.throws(()=>createUsdReceiptVerifier({trustedIssuers:[{...issuer,publicKeyPem:ec.publicKey.export({type:'spki',format:'pem'})}]}));
});
