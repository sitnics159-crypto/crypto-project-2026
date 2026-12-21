import {createHash,createPublicKey,verify,randomBytes} from 'node:crypto';
// Isolated verification primitive. Not an authentication endpoint.
// resolveTrustedKey must be supplied by server-side wallet contract verification,
// never by the browser. No production wiring until trusted key resolution exists.
export const OWNER='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8';
export const DOMAIN='crypto-project-2026.onrender.com';
export const PERSONAL_WATCH_DOMAIN='cryptos-wallet2027.onrender.com';
const allowedDomain=(domain,allowCandidate)=>domain===DOMAIN||(domain===PERSONAL_WATCH_DOMAIN&&allowCandidate===true);
const hash=b=>createHash('sha256').update(b).digest();
export function proofDigest(address,proof,{allowCandidate=false,domain=DOMAIN}={}){
 if(!allowedDomain(domain,allowCandidate)|| (address!==OWNER&&(!allowCandidate||!/^0:[0-9a-f]{64}$/.test(address)))||proof.domain?.value!==domain||proof.domain.lengthBytes!==Buffer.byteLength(domain)||!Number.isSafeInteger(proof.timestamp)||proof.timestamp<0||typeof proof.payload!=='string'||! /^[0-9a-f]{64}$/.test(proof.payload))throw Error('Invalid proof');
 const wc=Buffer.alloc(4),len=Buffer.alloc(4),ts=Buffer.alloc(8);
 len.writeUInt32LE(Buffer.byteLength(domain));ts.writeBigUInt64LE(BigInt(proof.timestamp));
 return hash(Buffer.concat([Buffer.from([255,255]),Buffer.from('ton-connect'),hash(Buffer.concat([Buffer.from('ton-proof-item-v2/'),wc,Buffer.from(address.slice(2),'hex'),len,Buffer.from(domain),ts,Buffer.from(proof.payload)]))]));
}
export function issueChallenge(){return randomBytes(32).toString('hex');}
export async function verifyOwnerProof({address,network,proof}, {sessionId,challenge,now=Math.floor(Date.now()/1000),resolveTrustedKey,consumeChallenge,onReject=()=>{},allowCandidate=false,domain=DOMAIN}={}){
 const reject=code=>{try{onReject(code);}catch{}return false;};
 try{
 if(!allowedDomain(domain,allowCandidate))return reject('domain_mismatch');
 if(address!==OWNER&&(!allowCandidate||typeof address!=='string'||!/^0:[0-9a-f]{64}$/.test(address)))return reject('owner_address_mismatch');
 if(network!=='-239'||typeof sessionId!=='string'||!sessionId||!challenge||challenge.sessionId!==sessionId||challenge.payload!==proof?.payload||!Number.isSafeInteger(challenge.issuedAt)||!Number.isSafeInteger(now)||now<challenge.issuedAt||now-challenge.issuedAt>300||proof.timestamp<challenge.issuedAt||proof.timestamp>now+30)return reject('challenge_or_timestamp_mismatch');
 if(typeof proof.signature!=='string'||! /^[A-Za-z0-9+/]{86}==$/.test(proof.signature)||typeof resolveTrustedKey!=='function'||typeof consumeChallenge!=='function')return reject('signature_encoding_or_configuration');
 const sig=Buffer.from(proof.signature,'base64');if(sig.length!==64||sig.toString('base64')!==proof.signature)return reject('signature_encoding');
 if(proof.domain?.value!==domain||proof.domain.lengthBytes!==Buffer.byteLength(domain))return reject('domain_mismatch');
 const digest=proofDigest(address,proof,{allowCandidate,domain});
 let key;try{key=await resolveTrustedKey(address);}catch{return reject('trusted_key_resolution_failed');}if(!Buffer.isBuffer(key)||key.length!==32)return reject('trusted_key_unavailable');
 const publicKey=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key]),format:'der',type:'spki'});
 if(!verify(null,digest,publicKey,sig))return reject('signature_invalid');
 // Atomic server-side compare-and-consume must bind nonce to the same session.
 return await consumeChallenge({sessionId,payload:challenge.payload,issuedAt:challenge.issuedAt,now})===true || reject('challenge_consumption_failed');
 }catch{return reject('verification_exception');}
}
