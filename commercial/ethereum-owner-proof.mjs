import { randomBytes, createHash } from 'node:crypto';
import { keccak_256 } from '@noble/hashes/sha3.js';

const P=0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N=0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G={x:0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,y:0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n};
const mod=(a,m)=>((a%m)+m)%m;
function pow(a,n,m){let r=1n;a=mod(a,m);while(n){if(n&1n)r=r*a%m;a=a*a%m;n>>=1n;}return r;}
function inv(a,m){if(mod(a,m)===0n)throw Error('inverse');return pow(mod(a,m),m-2n,m);}
function add(a,b){if(!a)return b;if(!b)return a;if(a.x===b.x&&mod(a.y+b.y,P)===0n)return null;const slope=a.x===b.x?mod(3n*a.x*a.x*inv(2n*a.y,P),P):mod((b.y-a.y)*inv(b.x-a.x,P),P);const x=mod(slope*slope-a.x-b.x,P);return{x,y:mod(slope*(a.x-x)-a.y,P)};}
function mul(k,p){let r=null,q=p;while(k){if(k&1n)r=add(r,q);q=add(q,q);k>>=1n;}return r;}
const bytes32=n=>Buffer.from(n.toString(16).padStart(64,'0'),'hex');
const hex=b=>'0x'+Buffer.from(b).toString('hex');
function recoverAddress(message,signature){
 if(typeof message!=='string'||typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))return null;
 const raw=Buffer.from(signature.slice(2),'hex'),r=BigInt('0x'+raw.subarray(0,32).toString('hex')),s=BigInt('0x'+raw.subarray(32,64).toString('hex'));
 let v=raw[64];if(v>=27)v-=27;if(v>1||r<=0n||r>=N||s<=0n||s>N/2n)return null;
 const x=r;if(x>=P)return null;const alpha=mod(x*x*x+7n,P),y0=pow(alpha,(P+1n)/4n,P),y=Number(y0&1n)===v?y0:P-y0;
 const R={x,y};if(mul(N,R)!==null)return null;
 const prefix=Buffer.from('\x19Ethereum Signed Message:\n'+Buffer.byteLength(message));
 const digest=Buffer.from(keccak_256(Buffer.concat([prefix,Buffer.from(message)])));
 const e=BigInt('0x'+digest.toString('hex'));
 const Q=mul(inv(r,N),add(mul(s,R),mul(mod(-e,N),G)));
 if(!Q)return null;
 const publicKey=Buffer.concat([bytes32(Q.x),bytes32(Q.y)]);
 return hex(Buffer.from(keccak_256(publicKey)).subarray(12));
}
export function ethereumProofMessage({origin,address,nonce,issuedAt}){
 if(typeof origin!=='string'||origin!=='https://crypto-project-2026.onrender.com'||typeof address!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(address)||typeof nonce!=='string'||! /^[0-9a-f]{64}$/.test(nonce)||!Number.isSafeInteger(issuedAt))throw Error('Invalid challenge');
 return 'Crypto Project 2026 wallet ownership proof\nOrigin: '+origin+'\nAddress: '+address.toLowerCase()+'\nNonce: '+nonce+'\nIssued At: '+issuedAt;
}
export function verifyEthereumOwnerProof(address,message,signature){
 try{return /^0x[0-9a-fA-F]{40}$/.test(address)&&recoverAddress(message,signature)===address.toLowerCase();}catch{return false;}
}
export function createEthereumSessionChallenge({origin='https://crypto-project-2026.onrender.com',clock=()=>Math.floor(Date.now()/1000),limit=128}={}){
 if(origin!=='https://crypto-project-2026.onrender.com'||!Number.isSafeInteger(limit)||limit<1||limit>1024)throw Error('Invalid challenge configuration');
 const pending=new Map();
 const prune=now=>{for(const [id,c] of pending)if(now<c.issuedAt||now-c.issuedAt>300)pending.delete(id);};
 return {
  issue(sessionId,address){
   if(typeof sessionId!=='string'||!sessionId||sessionId.length>255||typeof address!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(address))throw Error('Invalid session or address');
   const now=clock();prune(now);if(pending.size>=limit&&!pending.has(sessionId))throw Error('Challenge capacity');
   const nonce=randomBytes(32).toString('hex'),message=ethereumProofMessage({origin,address,nonce,issuedAt:now});
   pending.set(sessionId,{address:address.toLowerCase(),nonce,message,issuedAt:now});
   return {message,expiresAt:now+300};
  },
  verify(sessionId,{address,signature}){
   if(typeof sessionId!=='string'||!sessionId||!address||typeof signature!=='string')return false;
   const now=clock();prune(now);const c=pending.get(sessionId);
   if(!c||c.address!==String(address).toLowerCase()||now<c.issuedAt||now-c.issuedAt>300)return false;
   if(!verifyEthereumOwnerProof(c.address,c.message,signature))return false;
   pending.delete(sessionId);return true;
  }
 };
}
