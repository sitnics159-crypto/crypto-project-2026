import { randomBytes, createHash } from 'node:crypto';
import { normalizePublicRecipient } from './address-candidates.mjs';
import { PERSONAL_WATCH_DOMAIN, verifyOwnerProof } from '../commercial/ton-owner-proof.mjs';

// Read-only proof for the already configured 2027 watch address. It is NOT a
// new recipient registration, a finance proof, or a persistent wallet binding.
export function createPersonalTonWatchProof({address,resolveTrustedKey,clock=()=>Math.floor(Date.now()/1000)}={}){
 const candidate=normalizePublicRecipient('TON','ton-mainnet',address);
 if(!candidate||typeof resolveTrustedKey!=='function')return null;
 const pending=new Map(), verified=new Map();
 // Emit fixed stage/reason codes only; never log addresses, signatures, payloads or session IDs.
 const diagnostic=(stage,reason)=>{try{console.info(JSON.stringify({event:'personal_ton_proof',stage,reason}));}catch{}};
 const valid=id=>typeof id==='string'&&id.length>0&&id.length<=255;
 const prune=now=>{
  for(const [id,c] of pending)if(now<c.issuedAt||now-c.issuedAt>300)pending.delete(id);
  for(const [id,t] of verified)if(now<t||now-t>3600)verified.delete(id);
 };
 return {
  address:candidate.identity,
  issue(sessionId){
   if(!valid(sessionId))throw Error('invalid_session');
   const now=clock();prune(now);
   if(pending.size>=64&&!pending.has(sessionId))throw Error('challenge_capacity');
   const payload='435032303237544f'+randomBytes(24).toString('hex');
   pending.set(sessionId,{sessionId,payload,issuedAt:now});
   diagnostic('challenge','issued');
   return {payload,expiresAt:now+300,scope:'personal_watch_signature_only'};
  },
  matchesSavedProof(row){return row?.asset==='TON'&&row.address===candidate.identity&&!!row.verified_at;},
  isVerified(sessionId){prune(clock());return valid(sessionId)&&verified.has(sessionId);},
  async verify(sessionId,input,saveVerifiedProof){
   const fail={ownershipVerified:false,financialActivation:false,persisted:false};
   const reject=reason=>{diagnostic('verify',reason);return fail;};
   const now=clock();
   const previous=pending.get(sessionId);prune(now);
   const c=pending.get(sessionId);
   if(!valid(sessionId))return reject('invalid_session');
   if(!c)return reject(previous?'challenge_expired':'challenge_missing');
   if(!input||Object.keys(input).length!==3)return reject('invalid_input');
   const identity=typeof input.address==='string'&&/^0:[0-9a-fA-F]{64}$/.test(input.address)
    ?input.address.toLowerCase():normalizePublicRecipient('TON','ton-mainnet',input.address)?.identity;
   if(identity!==candidate.identity)return reject('configured_address_mismatch');
   if(input.network!=='-239')return reject('network_mismatch');
   const ok=await verifyOwnerProof({...input,address:identity},{sessionId,challenge:c,now,allowCandidate:true,domain:PERSONAL_WATCH_DOMAIN,resolveTrustedKey,onReject:reason=>diagnostic('verify',reason),consumeChallenge:()=>{
    const t=clock();if(pending.get(sessionId)!==c||t<c.issuedAt||t-c.issuedAt>300)return false;
    pending.delete(sessionId);return true;
   }});
   if(!ok)return fail;
   if(saveVerifiedProof){
    diagnostic('storage','proof_save_started');
    try { await saveVerifiedProof({asset:'TON',address:candidate.identity,challengeDigest:createHash('sha256').update(c.payload).digest('hex')}); }
    catch(error){ diagnostic('storage','proof_save_failed'); throw error; }
    diagnostic('storage','proof_save_committed');
   } else { diagnostic('storage','storage_unavailable'); }
   if(verified.size>=64&&!verified.has(sessionId))verified.delete(verified.keys().next().value);
   verified.set(sessionId,clock());
   diagnostic('verify','accepted');
   return {ownershipVerified:true,financialActivation:false,persisted:!!saveVerifiedProof,scope:'personal_watch_signature_only'};
  }
 };
}
