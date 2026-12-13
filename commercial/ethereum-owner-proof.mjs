import { randomBytes } from 'node:crypto';


const MASK=(1n<<64n)-1n;
const ROT=[0,1,62,28,27,36,44,6,55,20,3,10,43,25,39,41,45,15,21,8,18,2,61,56,14];
const RC=[1n,0x8082n,0x800000000000808an,0x8000000080008000n,0x808bn,0x80000001n,0x8000000080008081n,0x8000000000008009n,0x8an,0x88n,0x80008009n,0x8000000an,0x8000808bn,0x800000000000008bn,0x8000000000008089n,0x8000000000008003n,0x8000000000008002n,0x8000000000000080n,0x800an,0x800000008000000an,0x8000000080008081n,0x8000000000008080n,0x80000001n,0x8000000080008008n];
const rot=(v,n)=>n===0?v:((v<<BigInt(n))|(v>>BigInt(64-n)))&MASK;
function keccak256(input){
 const data=Buffer.from(input),rate=136,padded=Buffer.alloc(Math.ceil((data.length+1)/rate)*rate||rate);
 data.copy(padded);padded[data.length]=1;padded[padded.length-1]|=128;
 const a=Array(25).fill(0n);
 for(let off=0;off<padded.length;off+=rate){
  for(let i=0;i<rate;i++)a[Math.floor(i/8)]^=BigInt(padded[off+i])<<BigInt((i%8)*8);
  for(const rc of RC){
   const c=Array(5).fill(0n),d=Array(5).fill(0n);
   for(let x=0;x<5;x++)for(let y=0;y<5;y++)c[x]^=a[x+5*y];
   for(let x=0;x<5;x++)d[x]=c[(x+4)%5]^rot(c[(x+1)%5],1);
   for(let x=0;x<5;x++)for(let y=0;y<5;y++)a[x+5*y]^=d[x];
   const b=Array(25).fill(0n);
   for(let x=0;x<5;x++)for(let y=0;y<5;y++)b[y+5*((2*x+3*y)%5)]=rot(a[x+5*y],ROT[x+5*y]);
   for(let x=0;x<5;x++)for(let y=0;y<5;y++)a[x+5*y]=b[x+5*y]^((~b[(x+1)%5+5*y])&b[(x+2)%5+5*y]);
   a[0]^=rc;
  }
 }
 const out=Buffer.alloc(32);for(let i=0;i<32;i++)out[i]=Number((a[Math.floor(i/8)]>>BigInt((i%8)*8))&255n);return out;
}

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
export function recoverAddress(message,signature,scheme='Ethereum'){
 if(!['Ethereum','TRON'].includes(scheme))return null;
 if(typeof message!=='string'||typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))return null;
 const raw=Buffer.from(signature.slice(2),'hex'),r=BigInt('0x'+raw.subarray(0,32).toString('hex')),s=BigInt('0x'+raw.subarray(32,64).toString('hex'));
 let v=raw[64];if(v>=27)v-=27;if(v>1||r<=0n||r>=N||s<=0n||s>N/2n)return null;
 const x=r;if(x>=P)return null;const alpha=mod(x*x*x+7n,P),y0=pow(alpha,(P+1n)/4n,P),y=Number(y0&1n)===v?y0:P-y0;
 const R={x,y};if(mul(N,R)!==null)return null;
 const prefix=Buffer.from('\x19'+scheme+' Signed Message:\n'+Buffer.byteLength(message));
 const digest=keccak256(Buffer.concat([prefix,Buffer.from(message)]));
 const e=BigInt('0x'+digest.toString('hex'));
 const Q=mul(inv(r,N),add(mul(s,R),mul(mod(-e,N),G)));
 if(!Q)return null;
 const publicKey=Buffer.concat([bytes32(Q.x),bytes32(Q.y)]);
 return hex(keccak256(publicKey).subarray(12));
}
export function ethereumKeccak256(input){return '0x'+keccak256(Buffer.from(input)).toString('hex');}
export function ethereumProofMessage({origin,address,nonce,issuedAt}){
 if(typeof origin!=='string'||origin!=='https://crypto-project-2026.onrender.com'||typeof address!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(address)||typeof nonce!=='string'||! /^[0-9a-f]{64}$/.test(nonce)||!Number.isSafeInteger(issuedAt))throw Error('Invalid challenge');
 return 'Crypto Project 2026 wallet ownership proof\nOrigin: '+origin+'\nChain ID: 1\nAddress: '+address.toLowerCase()+'\nNonce: '+nonce+'\nIssued At: '+issuedAt;
}
export function verifyEthereumOwnerProof(address,message,signature){
 try{return /^0x[0-9a-fA-F]{40}$/.test(address)&&recoverAddress(message,signature)===address.toLowerCase();}catch{return false;}
}
export function createEthereumSessionChallenge({origin='https://crypto-project-2026.onrender.com',clock=()=>Math.floor(Date.now()/1000),limit=128,expectedAddress=null,expectedAddresses=null}={}){
 if(origin!=='https://crypto-project-2026.onrender.com'||!Number.isSafeInteger(limit)||limit<1||limit>1024||(expectedAddress!==null&&(typeof expectedAddress!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(expectedAddress))))throw Error('Invalid challenge configuration');
 if(expectedAddresses!==null&&(!Array.isArray(expectedAddresses)||expectedAddresses.length<1||expectedAddresses.length>16||expectedAddresses.some(a=>typeof a!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(a))))throw Error('Invalid address allowlist');
 const allowed=expectedAddresses===null?null:new Set(expectedAddresses.map(a=>a.toLowerCase()));
 const pending=new Map();
 const prune=now=>{for(const [id,c] of pending)if(now<c.issuedAt||now-c.issuedAt>300)pending.delete(id);};
 return {
  issue(sessionId,address){
   if(typeof sessionId!=='string'||!sessionId||sessionId.length>255||typeof address!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(address)||(expectedAddress&&address.toLowerCase()!==expectedAddress.toLowerCase())||(allowed&&!allowed.has(address.toLowerCase())))throw Error('Invalid session or address');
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
