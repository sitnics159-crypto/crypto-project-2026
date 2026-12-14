import {issueChallenge,verifyOwnerProof} from './ton-owner-proof.mjs';
// Ephemeral only: restart invalidates outstanding challenges. No financial authority.
export function createTonSessionChallenge({resolveTrustedKey,clock=()=>Math.floor(Date.now()/1000),limit=128,allowCandidate=false}={}){
 if(typeof resolveTrustedKey!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>1024)throw Error('Invalid challenge configuration');
 const pending=new Map();
 const valid=id=>typeof id==='string'&&id.length>0&&id.length<=255;
 const prune=now=>{for(const [id,c] of pending)if(now<c.issuedAt||now-c.issuedAt>300)pending.delete(id);};
 return {
  issue(sessionId){
   if(!valid(sessionId))throw Error('Invalid session');
   const now=clock();prune(now);
   if(pending.size>=limit&&!pending.has(sessionId))throw Error('Challenge capacity');
   // Owner proof retries reuse the outstanding nonce instead of invalidating an in-flight wallet response.
   const existing=pending.get(sessionId);
   if(allowCandidate && existing) return {payload:existing.payload,expiresAt:existing.issuedAt+300};
   const c={sessionId,payload:issueChallenge(),issuedAt:now};
   pending.set(sessionId,c);
   return {payload:c.payload,expiresAt:now+300};
  },
  cancel(sessionId){if(valid(sessionId))pending.delete(sessionId);},
  async verify(sessionId,input,onReject=()=>{}){
   if(!valid(sessionId)||!input||typeof input!=='object')return false;
   const now=clock();prune(now);
   const challenge=pending.get(sessionId);
   if(!challenge){onReject('challenge_missing_or_expired');return false;}
   return verifyOwnerProof(input,{sessionId,challenge,now,resolveTrustedKey,onReject,allowCandidate,consumeChallenge:({payload,issuedAt})=>{
    const current=pending.get(sessionId),time=clock();
    if(current!==challenge||current.payload!==payload||current.issuedAt!==issuedAt||time<issuedAt||time-issuedAt>300)return false;
    pending.delete(sessionId);return true;
   }});
  }
 };
}
