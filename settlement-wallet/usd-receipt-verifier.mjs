import {createHash,createPublicKey,verify} from 'node:crypto';

// Proposed versioned attestation format, not a claim of provider support.
// Trust keys must be enrolled independently of the claimant.
const fields=['format','issuer','receiptId','recipientRef','currency','amountMinor','direction','environment','settlement','settledAt','documentSha256'];
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function canonicalUsdReceipt(a){
 if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).length!==fields.length||!fields.every(k=>Object.hasOwn(a,k)))throw Error('invalid attestation');
 if(a.format!=='cryptos-usd-receipt-v1'||!id(a.issuer)||!id(a.receiptId)||!id(a.recipientRef)||a.currency!=='USD'||
  typeof a.amountMinor!=='string'||!/^[1-9][0-9]{0,13}$/.test(a.amountMinor)||a.direction!=='credit'||a.environment!=='live'||a.settlement!=='settled'||
  !iso(a.settledAt)||typeof a.documentSha256!=='string'||!/^[a-f0-9]{64}$/.test(a.documentSha256))throw Error('invalid attestation');
 return Buffer.from(JSON.stringify(fields.map(field=>a[field])),'utf8');
}
export const receiptVerificationReadiness=()=>({status:'awaiting_trusted_issuer',format:'cryptos-usd-receipt-v1',issuerConfigured:false,durableReconciliation:false,liveVerificationEnabled:false});
// Offline evidence verification only. No receipt intake or live credentials.
export function createUsdReceiptVerifier({trustedIssuers=[],now=Date.now}={}){
 if(!Array.isArray(trustedIssuers)||trustedIssuers.length>16)throw Error('invalid trust registry');
 const trust=new Map();
 for(const row of trustedIssuers){
  if(!row||!id(row.issuer)||typeof row.ownerId!=='string'||!row.ownerId.trim()||row.ownerId.length>255||!id(row.recipientRef)||
     typeof row.publicKeyPem!=='string'||!row.publicKeyPem.startsWith('-----BEGIN PUBLIC KEY-----')||trust.has(row.issuer))throw Error('invalid trust registry');
  const key=createPublicKey(row.publicKeyPem);
  if(key.asymmetricKeyType!=='ed25519')throw Error('invalid issuer key');
  trust.set(row.issuer,{ownerId:row.ownerId,recipientRef:row.recipientRef,key});
 }
 const reject=reason=>({status:reason,issuerSignatureVerified:false,contributesToBalance:false,paymentsEnabled:false,transfersEnabled:false});
 return Object.freeze({verify({ownerId,attestation,signature,document}={}){
  try{
   const bytes=canonicalUsdReceipt(attestation),a=attestation,issuer=trust.get(a.issuer);
   if(!issuer||issuer.ownerId!==ownerId||issuer.recipientRef!==a.recipientRef)return reject('untrusted_or_wrong_recipient');
   const clock=now();
   if(!Number.isFinite(clock)||Date.parse(a.settledAt)>clock)return reject('invalid_settlement_time');
   if(!Buffer.isBuffer(document)||document.length===0||document.length>2*1024*1024)return reject('document_missing_or_too_large');
   if(createHash('sha256').update(document).digest('hex')!==a.documentSha256)return reject('document_hash_mismatch');
   if(typeof signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(signature))return reject('invalid_signature');
   const sig=Buffer.from(signature,'base64url');
   if(sig.length!==64||sig.toString('base64url')!==signature||!verify(null,bytes,issuer.key,sig))return reject('invalid_signature');
   // Future durable uniqueness must reconcile this key, not just the digest.
   return {status:'issuer_signature_verified_review_required',issuerSignatureVerified:true,documentHashVerified:true,
     reconciliationKey:createHash('sha256').update(JSON.stringify([a.issuer,a.receiptId])).digest('hex'),
     attestationDigest:createHash('sha256').update(bytes).digest('hex'),
     currency:'USD',amountMinor:a.amountMinor,durableReconciliationRequired:true,
     contributesToBalance:false,paymentsEnabled:false,transfersEnabled:false};
  }catch{return reject('invalid_evidence');}
 }});
}
