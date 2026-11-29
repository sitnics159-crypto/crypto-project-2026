// Inputs must come from authenticated independent storage and trusted database reads.
// Advisory recovery gate; does not authenticate the checkpoint or enable payments.
export function revocationRecoveryReady(checkpoint,restored,now=Date.now()){
 if(!checkpoint||!restored||checkpoint.authenticated!==true||checkpoint.complete!==true||restored.complete!==true)return false;
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(checkpoint.verifiedAt)||checkpoint.verifiedAt<0||checkpoint.verifiedAt>now||now-checkpoint.verifiedAt>300000)return false;
 if(typeof checkpoint.sequence!=='bigint'||checkpoint.sequence<0n||typeof restored.sequence!=='bigint'||restored.sequence!==checkpoint.sequence)return false;
 if(!Array.isArray(checkpoint.revokedKeyIds)||!Array.isArray(restored.revokedKeyIds))return false;
 const valid=ids=>ids.every(id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))&&new Set(ids).size===ids.length;
 if(!valid(checkpoint.revokedKeyIds)||!valid(restored.revokedKeyIds))return false;
 const local=new Set(restored.revokedKeyIds);
 return local.size===checkpoint.revokedKeyIds.length&&checkpoint.revokedKeyIds.every(id=>local.has(id));
}
