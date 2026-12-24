import {randomBytes,createHash} from 'node:crypto';
import {normalizePublicRecipient} from './address-candidates.mjs';
import {verifyBitcoinSimpleProof} from './bitcoin-owner-proof.mjs';
export function createBitcoinProofChallenges({configuredAddress,clock=Date.now}={}){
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
   const message=['CryptoS Wallet2027 ownership proof ONLY','No transaction, approval or transfer','Origin: https://cryptos-wallet2027.onrender.com','Chain: Bitcoin Mainnet','Address: '+address,'Nonce: '+nonce,'Issued At: '+now].join('\n');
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
