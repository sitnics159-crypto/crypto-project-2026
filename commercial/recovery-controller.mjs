import {verifyRevocationCheckpoint} from './revocation-checkpoint.mjs';
// Adapter must hold the shared financial lock throughout, commit deny on mismatch,
// and obtain trust configuration independently of the restored database.
export async function reconcileRecovery(adapter,source){
 await adapter.block();
 try{
 const {checkpoint,signature,trust}=await source.readAuthenticated();
 return await adapter.withFinancialLock(async tx=>{
 const restored=await tx.readRevocations();
 // A missing volatile lease may be rebuilt only from a signed checkpoint
 // matching the independently retained sequence floor and the complete local revocation set.
 if(restored.sequence===null && checkpoint?.sequence!==trust?.minimumSequence)return false;
 const candidate=restored.sequence===null?{...restored,sequence:trust.minimumSequence}:restored;
 if(!verifyRevocationCheckpoint(checkpoint,signature,trust,candidate))return false;
 return (await tx.open(checkpoint.sequence,[...checkpoint.revokedKeyIds].sort()))===true;
 });
 }catch{await adapter.block();return false;}
}
