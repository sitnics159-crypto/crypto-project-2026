import {createUsdReceiptVerifier} from './usd-receipt-verifier.mjs';

const validOwner = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 255 && value.trim() === value && !/[\x00-\x1f\x7f]/.test(value);
const flags = Object.freeze({currency:'USD',contributesToBalance:false,paymentsEnabled:false,transfersEnabled:false});
const denied = status => ({status,...flags,recorded:false});

// Server-only, deliberately not routed or enabled in production. The trust registry
// must be configured independently by an authorized operator, never by the claimant.
export function createUsdReceiptReconciliation({withTransaction,trustedIssuers=[],now=Date.now}={}) {
  if(typeof withTransaction !== 'function') throw new TypeError('transaction required');
  const verifier=createUsdReceiptVerifier({trustedIssuers,now});
  return Object.freeze({
    async record(input) {
      if(!validOwner(input?.ownerId)) return denied('invalid_owner');
      const ownerId=input.ownerId;
      const proof=verifier.verify(input);
      if(proof.status!=='issuer_signature_verified_review_required' ||
         proof.issuerSignatureVerified!==true || proof.documentHashVerified!==true)
        return denied('evidence_rejected');
      const key=proof.reconciliationKey,digest=proof.attestationDigest,
        amount=proof.amountMinor,settledAt=input.attestation.settledAt;
      try {
        return await withTransaction(async db=>{
          const inserted=await db.query(
            'INSERT INTO personal_wallet.usd_receipt_evidence (reconciliation_key,owner_id,attestation_digest,amount_minor,settled_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (reconciliation_key) DO NOTHING RETURNING reconciliation_key',
            [key,ownerId,digest,amount,settledAt]);
          if(inserted.rowCount===1 && inserted.rows?.[0]?.reconciliation_key===key)
            return {status:'evidence_recorded_review_required',...flags,recorded:true};
          if(inserted.rowCount!==0 || inserted.rows?.length!==0) throw Error('invalid insert response');
          // Exact replay returns idempotently, but conflicting content or owner never
          // reveals information about an existing record.
          const existing=await db.query(
            'SELECT reconciliation_key FROM personal_wallet.usd_receipt_evidence WHERE reconciliation_key=$1 AND owner_id=$2 AND attestation_digest=$3 AND amount_minor=$4 AND settled_at=$5',
            [key,ownerId,digest,amount,settledAt]);
          if(existing.rowCount===1 && existing.rows?.[0]?.reconciliation_key===key)
            return {status:'evidence_already_recorded_review_required',...flags,recorded:false};
          return denied('evidence_conflict');
        });
      } catch {
        return denied('storage_unavailable');
      }
    },
    async readEvidenceSummary(ownerId) {
      if(!validOwner(ownerId)) return {status:'invalid_owner',...flags,recordCount:null,reviewRequiredEvidenceMinor:null};
      try {
        const result=await withTransaction(db=>db.query(
          'SELECT count(*)::text AS record_count, COALESCE(sum(amount_minor),0)::text AS review_required_minor FROM personal_wallet.usd_receipt_evidence WHERE owner_id=$1',[ownerId]));
        const row=result.rows?.[0];
        if(result.rowCount!==1 || typeof row?.record_count!=='string' ||
           typeof row.review_required_minor!=='string' || !/^(0|[1-9][0-9]{0,19})$/.test(row.record_count) ||
           !/^(0|[1-9][0-9]{0,39})$/.test(row.review_required_minor) ||
           ((row.record_count==='0')!==(row.review_required_minor==='0'))) throw Error('invalid evidence summary');
        return {status:'evidence_review_only',...flags,recordCount:row.record_count,reviewRequiredEvidenceMinor:row.review_required_minor};
      } catch {
        return {status:'storage_unavailable',...flags,recordCount:null,reviewRequiredEvidenceMinor:null};
      }
    }
  });
}
