import { randomBytes, createHash } from 'node:crypto';
import { recoverAddress } from './ethereum-owner-proof.mjs';
import { TRON_OWNER as ADDRESS } from '../wallet/tron-signing.mjs';
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function tronAddress(hex){
 const payload=Buffer.from('41'+hex.slice(2),'hex');
 const hash=b=>createHash('sha256').update(b).digest();
 let n=BigInt('0x'+Buffer.concat([payload,hash(hash(payload)).subarray(0,4)]).toString('hex')),out='';
 while(n){out=alphabet[Number(n%58n)]+out;n/=58n;}
 return out;
}
export function createTronSessionChallenge({clock=()=>Math.floor(Date.now()/1000)}={}){
 const pending=new Map();
 function prune(now){for(const [id,c] of pending)if(now<c.time||now-c.time>=300)pending.delete(id);}
 return {
 issue(id,address){
  if(typeof id!=='string'||!id||id.length>255||address!==ADDRESS)throw Error('Invalid challenge');
  const time=clock();prune(time);
  if(pending.size>=128&&!pending.has(id))throw Error('Capacity');
  const message='Crypto Project 2026 ownership proof\nOrigin: https://crypto-project-2026.onrender.com\nNetwork: TRON Mainnet\nAddress: '+ADDRESS+'\nNonce: '+randomBytes(32).toString('hex')+'\nIssued At: '+time;
  // Random, unguessable transfer code; never includes session/identity data.
  let code;do{code=randomBytes(8).toString('hex');}while([...pending.values()].some(c=>c.code===code));
  pending.set(id,{message,time,code,signature:null});return {message,expiresAt:time+300,code};
 },
 // Reading or submitting via the code never confirms ownership or writes to the registry.
 lookup(code){prune(clock());const c=[...pending.values()].find(c=>c.code===code);return c?{message:c.message,expiresAt:c.time+300}:null;},
 submit(code,signature){prune(clock());const c=[...pending.values()].find(c=>c.code===code);
  if(!c||typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))return false;
  c.signature=signature;return true;
 },
 submitted(id,code){prune(clock());const c=pending.get(id);return c&&c.code===code?c.signature:null;},
 verify(id,input){
  prune(clock());const c=pending.get(id);
  if(!c||input?.address!==ADDRESS||typeof input.signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(input.signature))return false;
  try{const recovered=recoverAddress(c.message,input.signature,'TRON');if(!recovered||tronAddress(recovered)!==ADDRESS)return false;pending.delete(id);return true;}catch{return false;}
 }
 };
}
