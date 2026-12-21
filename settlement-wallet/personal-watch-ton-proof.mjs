import { issueChallenge, verifyOwnerProof, PERSONAL_WATCH_DOMAIN } from '../commercial/ton-owner-proof.mjs';
import { normalizePublicRecipient } from './address-candidates.mjs';
// Proof is only a session-level observation of the configured watch address.
// No recipient registry, payment address, or financial rights are changed.
export function createPersonalWatchTonProof(address,{resolveTrustedKey,clock=()=>Math.floor(Date.now()/1000)}={}){
 const owner=normalizePublicRecipient('TON','ton-mainnet',address)?.identity;
 if(!owner||typeof resolveTrustedKey!=='function')return null;
 const pending=new Map(),verified=new Map();
 const validSession=id=>typeof id==='string'&&id.length>0&&id.length<=255;
 const prune=now=>{for(const [id,c] of pending)if(c.issuedAt+300<now||c.issuedAt>now)pending.delete(id);for(const [id,until] of verified)if(until<now)verified.delete(id);};
 const reply=ok=>({ownershipVerified:ok,scope:'personal_watch_address_ownership_only',financialActivation:false,persisted:false});
 return {
  issue(id){const now=clock();prune(now);if(!validSession(id)||(!pending.has(id)&&pending.size>=64))return null;
   const payload=issueChallenge();pending.set(id,{sessionId:id,issuedAt:now,payload});return {payload,expiresAt:now+300};
  },
  status(id){const now=clock();prune(now);return validSession(id)&&verified.has(id);},
  async verify(id,input){
   const now=clock();prune(now);const c=pending.get(id);
   if(!validSession(id)||!c||input?.address!==owner||input?.network!=='-239'||!input?.proof||Object.keys(input).length!==3)return reply(false);
   const ok=await verifyOwnerProof(input,{sessionId:id,challenge:c,now,allowCandidate:true,domain:PERSONAL_WATCH_DOMAIN,resolveTrustedKey,consumeChallenge:()=>{
    const t=clock();if(pending.get(id)!==c||t<c.issuedAt||t>c.issuedAt+300)return false;
    pending.delete(id);return true;
   }});
   if(ok){if(verified.size>=64&&!verified.has(id))verified.delete(verified.keys().next().value);verified.set(id,clock()+1800);}
   return reply(ok);
  }
 };
}
