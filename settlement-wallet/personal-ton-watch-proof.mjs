import { randomBytes } from 'node:crypto';
import { normalizePublicRecipient } from './address-candidates.mjs';
import { OWNER, PERSONAL_WATCH_DOMAIN, verifyOwnerProof } from '../commercial/ton-owner-proof.mjs';

// Read-only proof for the already configured 2027 watch address. It is NOT a
// new recipient registration, a finance proof, or a persistent wallet binding.
export function createPersonalTonWatchProof({address,resolveTrustedKey,clock=()=>Math.floor(Date.now()/1000)}={}){
 const candidate=normalizePublicRecipient('TON','ton-mainnet',address);
 if(!candidate||candidate.identity===OWNER||typeof resolveTrustedKey!=='function')return null;
 const pending=new Map(), verified=new Map();
 const valid=id=>typeof id==='string'&&id.length>0&&id.length<=255;
 const prune=now=>{
  for(const [id,c] of pending)if(now<c.issuedAt||now-c.issuedAt>300)pending.delete(id);
  for(const [id,t] of verified)if(now<t||now-t>3600)verified.delete(id);
 };
 return {
  issue(sessionId){
   if(!valid(sessionId))throw Error('invalid_session');
   const now=clock();prune(now);
   if(pending.size>=64&&!pending.has(sessionId))throw Error('challenge_capacity');
   const payload='435032303237544f'+randomBytes(24).toString('hex');
   pending.set(sessionId,{sessionId,payload,issuedAt:now});
   return {payload,expiresAt:now+300,scope:'personal_watch_signature_only'};
  },
  isVerified(sessionId){prune(clock());return valid(sessionId)&&verified.has(sessionId);},
  async verify(sessionId,input){
   const fail={ownershipVerified:false,financialActivation:false,persisted:false};
   const now=clock();prune(now);
   const c=pending.get(sessionId);
   if(!valid(sessionId)||!c||!input||Object.keys(input).length!==3||input.address!==candidate.identity||input.network!=='-239')return fail;
   const ok=await verifyOwnerProof(input,{sessionId,challenge:c,now,allowCandidate:true,domain:PERSONAL_WATCH_DOMAIN,resolveTrustedKey,consumeChallenge:()=>{
    const t=clock();if(pending.get(sessionId)!==c||t<c.issuedAt||t-c.issuedAt>300)return false;
    pending.delete(sessionId);return true;
   }});
   if(!ok)return fail;
   if(verified.size>=64&&!verified.has(sessionId))verified.delete(verified.keys().next().value);
   verified.set(sessionId,clock());
   return {ownershipVerified:true,financialActivation:false,persisted:false,scope:'personal_watch_signature_only'};
  }
 };
}
