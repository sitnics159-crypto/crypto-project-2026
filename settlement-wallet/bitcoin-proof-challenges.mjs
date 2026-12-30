import {randomBytes,createHash} from 'node:crypto';
import {normalizePublicRecipient} from './address-candidates.mjs';
import {verifyBitcoinSimpleProof} from './bitcoin-owner-proof.mjs';
export function createBitcoinProofChallenges({configuredAddress,clock=Date.now,scope="wallet2027"}={}){
 const candidate=normalizePublicRecipient('BTC','bitcoin-mainnet',configuredAddress);
 if(!candidate||!/^segwit-v0:[0-9a-f]{40}$/.test(candidate.identity))throw Error('unsupported_bitcoin_address');
 const program=candidate.identity.slice(10), pending=new Map();
 const validSession=s=>typeof s==='string'&&s.length>0&&s.length<=255;
 return Object.freeze({
  issue(session,address){
   if(!validSession(session)||address!==candidate.address)throw Error('invalid_challenge');
   const now=clock();
   for(const [k,v] of pending)if(v.expiresAt<=now)pending.delete(k);
   if(!pending.has(session)&&pending.size>=64)throw Error('challenge_capacity');
   const nonce=randomBytes(32).toString('hex');
   const message=[(scope==='wallet2026'?'Crypto Wallet 2026 ownership proof ONLY':'CryptoS Wallet2027 ownership proof ONLY'),'No transaction, approval or transfer',(scope==='wallet2026'?'Origin: https://crypto-project-2026.onrender.com':'Origin: https://cryptos-wallet2027.onrender.com'),'Chain: Bitcoin Mainnet','Address: '+address,'Nonce: '+nonce,'Issued At: '+now].join('\n');
   const challenge=Object.freeze({address,message,expiresAt:now+300000});
   pending.set(session,challenge);
   return challenge;
  },
  verify(session,address,signature,onVerified){
   if(!validSession(session)||address!==candidate.address)return false;
   const c=pending.get(session);
   if(!c)return false;
   pending.delete(session);
   const verified=c.expiresAt>clock()&&verifyBitcoinSimpleProof(program,c.message,signature);
   if(verified&&typeof onVerified==='function')onVerified(Object.freeze({asset:'BTC',address:c.address,challengeDigest:createHash('sha256').update(c.message,'utf8').digest('hex')}));
   return verified;
  }
 });
}

// A short-lived signing-only handoff. No Google tokens, shared sessions or
// owner account data leave the authenticated desktop. A separate challenge
// service prevents a mobile request replacing a normal desktop proof.
export function createBitcoinDevicePairing({configuredAddress,clock=Date.now,scope="wallet2027"}={}){
 const challenges=createBitcoinProofChallenges({configuredAddress,clock}),pairs=new Map();
 const validCode=code=>typeof code==='string'&&/^[a-f0-9]{24}$/.test(code);
 const clean=()=>{for(const [code,row] of pairs)if(row.challenge.expiresAt<=clock())pairs.delete(code);};
 const entry=code=>{clean();return validCode(code)?pairs.get(code):undefined;};
 return Object.freeze({
  start(session,address){
   if(typeof session!=='string'||!session||session.length>255||address!==configuredAddress)throw Error('invalid_pair');
   clean();for(const [code,row] of pairs)if(row.session===session)pairs.delete(code);
   if(pairs.size>=32)throw Error('pair_capacity');
   const code=randomBytes(12).toString('hex'),challenge=challenges.issue(code,address);
   pairs.set(code,{session,challenge,proof:null,failed:false});
   return {code,expiresAt:challenge.expiresAt};
  },
  lookup(code){const row=entry(code);return row&&!row.proof&&!row.failed?row.challenge:null;},
  submit(code,signature){
   const row=entry(code);if(!row||row.proof||row.failed||typeof signature!=='string'||signature.length>160)return false;
   const valid=challenges.verify(code,row.challenge.address,signature,p=>{row.proof=p;});
   if(!valid)row.failed=true;
   return valid&&!!row.proof;
  },
  finish(session,code){
   const row=entry(code);if(!row||row.session!==session)return {status:'unavailable'};
   if(row.failed){pairs.delete(code);return {status:'rejected'};}
   if(!row.proof)return {status:'pending'};
   pairs.delete(code);return {status:'verified',proof:row.proof};
  }
 });
}
