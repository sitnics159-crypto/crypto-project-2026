// Only accept server-verified authentication evidence, never client claims.
// This policy does not implement MFA or consume challenges.
export function approvalAuthReady(evidence,request,now=Date.now()){
 if(!evidence||!request||!Number.isSafeInteger(now)||evidence.verified!==true||evidence.method!=='webauthn'||evidence.userVerified!==true)return false;
 for(const field of ['actorId','sessionId','challengeId','approvalDigest']){
 if(typeof request[field]!=='string'||!request[field]||evidence[field]!==request[field])return false;
 }
 if(!/^[a-f0-9]{64}$/.test(request.approvalDigest))return false;
 return evidence.consumed===false&&Number.isSafeInteger(evidence.verifiedAt)&&evidence.verifiedAt>=0&&evidence.verifiedAt<=now&&now-evidence.verifiedAt<=300000;
}
