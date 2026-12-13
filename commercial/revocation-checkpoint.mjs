import {createPublicKey,verify} from 'node:crypto';
import {revocationRecoveryReady} from './revocation-recovery.mjs';
// Trust anchor and minimum sequence must be supplied from independent trusted configuration.
export function verifyRevocationCheckpoint(c,signature,trust,restored,now=Date.now()){
 try{
 if(!c||!trust||typeof trust.minimumSequence!=='bigint'||typeof c.sequence!=='bigint'||c.sequence<trust.minimumSequence||c.sequence<0n||c.sequence>9223372036854775807n||!Number.isSafeInteger(c.issuedAt)||!Buffer.isBuffer(signature)||signature.length!==64||!Array.isArray(c.revokedKeyIds)||c.complete!==true)return false;
 if(c.revokedKeyIds.some(x=>typeof x!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)))return false;
 const key=createPublicKey(trust.publicKeyPem);
 if(key.asymmetricKeyType!=='ed25519')return false;
 const payload=Buffer.from(JSON.stringify(['CP2026:sandbox:revocations:v1',c.sequence.toString(),c.issuedAt,c.complete,[...c.revokedKeyIds].sort()]));
 if(!verify(null,payload,key,signature))return false;
 return revocationRecoveryReady({authenticated:true,complete:true,sequence:c.sequence,verifiedAt:c.issuedAt,revokedKeyIds:c.revokedKeyIds},restored,now);
 }catch{return false;}
}
