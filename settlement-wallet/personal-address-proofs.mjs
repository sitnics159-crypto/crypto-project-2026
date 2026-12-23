// Scope-separated ephemeral proof model. Never stores a private key or moves funds.
// A future authenticated route must supply a trusted, complete existing-recipient registry.
import { randomBytes, createHash } from 'node:crypto';
import { createRecipientCandidate, normalizePublicRecipient } from './address-candidates.mjs';
import { verifyEthereumOwnerProof } from '../commercial/ethereum-owner-proof.mjs';
import { verifyOwnerProof } from '../commercial/ton-owner-proof.mjs';

const ORIGIN='https://crypto-project-2026.onrender.com';
const TTL=300;
const allowed=(asset,rail)=>(asset==='ETH'&&rail==='ethereum-mainnet')||(asset==='TON'&&rail==='ton-mainnet');
const validSession=id=>typeof id==='string'&&id.length>0&&id.length<=255;
const keyOf=(session,asset)=>JSON.stringify([session,asset]);
// Registry must be passed by the authenticated server, never a browser.
function validate(input,existingRecipients){
  if(!Array.isArray(existingRecipients)||!allowed(input?.asset,input?.rail)||(input?.asset==='TON'&&input?.source!=='keeper'))throw Error('unsupported_or_registry_unavailable');
  const c=createRecipientCandidate(input,{existingRecipients});
  if(c.duplicateOfExisting!==false)throw Error('duplicate_or_registry_unavailable');
  return c;
}
export function createPersonalAddressProofs({resolveTrustedTonKey,clock=()=>Math.floor(Date.now()/1000),limit=64,origin=ORIGIN,configuredEthAddress=null}={}){
  if(![ORIGIN,'https://cryptos-wallet2027.onrender.com'].includes(origin))throw Error('invalid_origin');
  if(typeof resolveTrustedTonKey!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>256)throw Error('invalid_configuration');
  const configured=configuredEthAddress===null?null:normalizePublicRecipient('ETH','ethereum-mainnet',configuredEthAddress);
  if(configuredEthAddress!==null&&(!configured||origin===ORIGIN))throw Error('invalid_configured_eth_address');
  const validateCandidate=(input,existingRecipients)=>{
    if(!configured)return validate(input,existingRecipients);
    const candidate=createRecipientCandidate(input,{existingRecipients:[]});
    if(candidate.asset!=='ETH'||candidate.rail!=='ethereum-mainnet'||candidate.source!=='trust_wallet'||candidate.address!==configured.address)throw Error('configured_address_mismatch');
    return candidate;
  };
  const pending=new Map();
  const prune=now=>{for(const [k,c] of pending)if(now<c.issuedAt||now-c.issuedAt>TTL)pending.delete(k);};
  return {
    issue(sessionId,input,existingRecipients){
      if(!validSession(sessionId))throw Error('invalid_session');
      const candidate=validateCandidate(input,existingRecipients);
      const {asset,rail,address}=candidate;
      const now=clock();if(!Number.isSafeInteger(now)||now<0)throw Error('invalid_clock');prune(now);
      const k=keyOf(sessionId,asset);
      if(pending.size>=limit&&!pending.has(k))throw Error('challenge_capacity');
      // TON verifier accepts a hex payload. Scope marker + 192 bits of entropy.
      const nonce='435032303237544f'+randomBytes(24).toString('hex');
      const identity=normalizePublicRecipient(asset,rail,address).identity;
      const message=asset==='ETH'?'CryptoS Wallet2027 personal wallet ownership proof ONLY\nNo transaction, approval or transfer\nOrigin: '+origin+'\nChain ID: 1\nAddress: '+identity+'\nNonce: '+nonce+'\nIssued At: '+now:null;
      pending.set(k,{sessionId,candidate,identity,payload:nonce,issuedAt:now,message});
      return {asset,rail,scope:'personal_wallet_ownership_only',expiresAt:now+TTL,...(asset==='ETH'?{message}:{payload:nonce})};
    },
    async verify(sessionId,asset,proof,existingRecipients){
      const fail=()=>({ownershipVerified:false,paymentsEnabled:false,financialActivation:false,persisted:false});
      if(!validSession(sessionId)||!['ETH','TON'].includes(asset))return fail();
      const now=clock();if(!Number.isSafeInteger(now)||now<0)return fail();prune(now);
      const k=keyOf(sessionId,asset),c=pending.get(k);
      if(!c||!proof||typeof proof!=='object')return fail();
      try {const {asset,rail,address,source}=c.candidate;validateCandidate({asset,rail,address,source},existingRecipients);}catch{return fail();}
      const consume=()=>{
        const t=clock();if(!Number.isSafeInteger(t)||pending.get(k)!==c||t<c.issuedAt||t-c.issuedAt>TTL)return false;
        pending.delete(k);return true;
      };
      let verified=false;
      if(asset==='ETH'){
        if(Object.keys(proof).length!==2||typeof proof.address!=='string'||proof.address.toLowerCase()!==c.identity||typeof proof.signature!=='string')return fail();
        verified=verifyEthereumOwnerProof(c.identity,c.message,proof.signature)&&consume();
      }else{
        if(Object.keys(proof).length!==3||proof.address!==c.identity||proof.network!=='-239')return fail();
        verified=await verifyOwnerProof(proof,{sessionId,challenge:c,now,allowCandidate:true,resolveTrustedKey:resolveTrustedTonKey,consumeChallenge:consume});
      }
      if(!verified)return fail();
      return {challengeDigest:createHash('sha256').update(c.payload).digest('hex'),ownershipVerified:true,scope:'personal_wallet_ownership_only',asset,rail:c.candidate.rail,address:c.candidate.address,paymentsEnabled:false,financialActivation:false,persisted:false,contributesToBalance:false};
    }
  };
}
