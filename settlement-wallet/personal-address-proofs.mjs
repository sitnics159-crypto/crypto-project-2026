// Scope-separated ephemeral proof model. Never stores a private key or moves funds.
// A future authenticated route must supply a trusted, complete existing-recipient registry.
import { randomBytes } from 'node:crypto';
import { createRecipientCandidate, normalizePublicRecipient } from './address-candidates.mjs';
import { verifyOwnerProof } from '../commercial/ton-owner-proof.mjs';

const TTL=300;
const allowed=(asset,rail)=>asset==='TON'&&rail==='ton-mainnet';
const validSession=id=>typeof id==='string'&&id.length>0&&id.length<=255;
const keyOf=(session,asset)=>JSON.stringify([session,asset]);
// Registry must be passed by the authenticated server, never a browser.
function validate(input,existingRecipients){
  if(!Array.isArray(existingRecipients)||!allowed(input?.asset,input?.rail)||input?.source!=='keeper')throw Error('unsupported_or_registry_unavailable');
  const c=createRecipientCandidate(input,{existingRecipients});
  if(c.duplicateOfExisting!==false)throw Error('duplicate_or_registry_unavailable');
  return c;
}
export function createPersonalAddressProofs({resolveTrustedTonKey,clock=()=>Math.floor(Date.now()/1000),limit=64}={}){
  if(typeof resolveTrustedTonKey!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>256)throw Error('invalid_configuration');
  const pending=new Map();
  const prune=now=>{for(const [k,c] of pending)if(now<c.issuedAt||now-c.issuedAt>TTL)pending.delete(k);};
  return {
    issue(sessionId,input,existingRecipients){
      if(!validSession(sessionId))throw Error('invalid_session');
      const candidate=validate(input,existingRecipients);
      const {asset,rail,address}=candidate;
      const now=clock();if(!Number.isSafeInteger(now)||now<0)throw Error('invalid_clock');prune(now);
      const k=keyOf(sessionId,asset);
      if(pending.size>=limit&&!pending.has(k))throw Error('challenge_capacity');
      // TON verifier accepts a hex payload. Scope marker + 192 bits of entropy.
      const nonce='435032303237544f'+randomBytes(24).toString('hex');
      const identity=normalizePublicRecipient(asset,rail,address).identity;
      pending.set(k,{sessionId,candidate,identity,payload:nonce,issuedAt:now});
      return {asset,rail,scope:'personal_wallet_ownership_only',expiresAt:now+TTL,payload:nonce};
    },
    async verify(sessionId,asset,proof,existingRecipients){
      const fail=()=>({ownershipVerified:false,paymentsEnabled:false,financialActivation:false,persisted:false});
      if(!validSession(sessionId)||asset!=='TON')return fail();
      const now=clock();if(!Number.isSafeInteger(now)||now<0)return fail();prune(now);
      const k=keyOf(sessionId,asset),c=pending.get(k);
      if(!c||!proof||typeof proof!=='object')return fail();
      try {const {asset,rail,address,source}=c.candidate;validate({asset,rail,address,source},existingRecipients);}catch{return fail();}
      const consume=()=>{
        const t=clock();if(!Number.isSafeInteger(t)||pending.get(k)!==c||t<c.issuedAt||t-c.issuedAt>TTL)return false;
        pending.delete(k);return true;
      };
      if(Object.keys(proof).length!==3||proof.address!==c.identity||proof.network!=='-239')return fail();
      const verified=await verifyOwnerProof(proof,{sessionId,challenge:c,now,allowCandidate:true,resolveTrustedKey:resolveTrustedTonKey,consumeChallenge:consume});
      if(!verified)return fail();
      return {ownershipVerified:true,scope:'personal_wallet_ownership_only',asset,rail:c.candidate.rail,address:c.candidate.address,paymentsEnabled:false,financialActivation:false,persisted:false,contributesToBalance:false};
    }
  };
}
