import {receiptVerificationReadiness} from './usd-receipt-verifier.mjs';
// Existing Neon snapshots are historical observations, not receipts.
const proofStates=new Set(['saved','awaiting','unavailable','not_configured']);
export function summarizeIndependentUsd({rows=null,ownerProofStatus='not_configured',now=Date.now()}={}) {
 const status=proofStates.has(ownerProofStatus)?ownerProofStatus:'unavailable';
 const observations=[];
 let ledgerStatus=Array.isArray(rows)?'available':'unavailable';
 if(Array.isArray(rows)){
   // Only the existing allowed source; no maib, stablecoins or unknown providers.
   const eligible=rows.filter(r=>r?.provider==='paypal'&&r.currency==='USD');
   if(eligible.length>1)ledgerStatus='invalid';
   else if(eligible.length===1){
     const row=eligible[0], t=row.observed_at instanceof Date?row.observed_at.getTime():
       typeof row.observed_at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(row.observed_at)?Date.parse(row.observed_at):NaN;
     if(typeof row.amount!=='string'||!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(row.amount)||!Number.isFinite(t)||t>now)ledgerStatus='invalid';
     else observations.push({source:'paypal',currency:'USD',amount:row.amount,observedAt:new Date(t).toISOString(),stale:now-t>86400000,providerVerified:false,contributesToBalance:false});
   }
 }
 return {currency:'USD',providerDependency:'optional',ownerProofStatus:status,ownerSignaturePreviouslyVerified:status==='saved',ledgerStatus,observations,verifiedBalance:null,receiptVerification:receiptVerificationReadiness().status,receiptVerificationDetails:receiptVerificationReadiness(),paymentsEnabled:false,transfersEnabled:false,providerVerified:false};
}
// Explicitly review-only: do not treat recorded evidence as actual funds.
function receiptEvidenceSummary(value,configured){
 const status=configured?'storage_unavailable':'not_configured';
 const unavailable={status,recordCount:null,reviewRequiredEvidenceMinor:null,contributesToBalance:false};
 if(value?.status!=='evidence_review_only'||value.contributesToBalance!==false||
    typeof value.recordCount!=='string'||!/^(0|[1-9][0-9]{0,19})$/.test(value.recordCount)||
    typeof value.reviewRequiredEvidenceMinor!=='string'||!/^(0|[1-9][0-9]{0,39})$/.test(value.reviewRequiredEvidenceMinor)||
    ((value.recordCount==='0')!==(value.reviewRequiredEvidenceMinor==='0')))return unavailable;
 return {status:'evidence_review_only',recordCount:value.recordCount,reviewRequiredEvidenceMinor:value.reviewRequiredEvidenceMinor,contributesToBalance:false};
}
export async function readIndependentUsd({ownerId,store,ownerService}){
 if(typeof ownerId!=='string'||!ownerId.trim()||ownerId.length>255)throw Error('authenticated owner required');
 const evidenceConfigured=typeof store?.readUsdReceiptEvidence==='function';
 const [rows,ownerProofStatus,evidence]=await Promise.all([
  typeof store?.readUsdSnapshots==='function'?Promise.resolve().then(()=>store.readUsdSnapshots(ownerId)).catch(()=>null):null,
  typeof ownerService?.restore==='function'?Promise.resolve().then(()=>ownerService.restore(ownerId)).then(x=>x===true?'saved':x===false?'awaiting':'unavailable').catch(()=>'unavailable'):'not_configured',
  evidenceConfigured?Promise.resolve().then(()=>store.readUsdReceiptEvidence(ownerId)).catch(()=>null):null
 ]);
 return {...summarizeIndependentUsd({rows,ownerProofStatus}),receiptEvidence:receiptEvidenceSummary(evidence,evidenceConfigured)};
}
