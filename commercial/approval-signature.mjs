import {createPublicKey,verify} from 'node:crypto';
import {approvalDigest} from './approval-digest.mjs';
// Sandbox signature protocol, NOT WebAuthn. Registry must be trusted server data.
export function verifyApprovalSignature(proposal,signature,credential){
 try{
 if(!credential||credential.active!==true||credential.reviewerId!==proposal.reviewerId||!Buffer.isBuffer(signature)||signature.length!==64)return false;
 const key=createPublicKey(credential.publicKeyPem);
 if(key.asymmetricKeyType!=='ed25519')return false;
 const message=Buffer.from('CP2026:sandbox:approval-signature:v1:'+approvalDigest(proposal),'utf8');
 return verify(null,message,key,signature);
 }catch{return false;}
}
