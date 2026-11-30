import {randomBytes} from 'node:crypto';
export function createWalletChallenges({verifySignature,origin,clock=Date.now}){
 if(typeof verifySignature!=='function') throw new Error('Signature verifier required');
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin) throw new Error('HTTPS origin required');
 const pending=new Map();
 return Object.freeze({
  issue(address,sessionId){
   if(typeof address!=='string'||!/^0x[0-9a-f]{40}$/i.test(address)||/^0x0{40}$/i.test(address)||typeof sessionId!=='string'||!sessionId||sessionId.length>128) throw new Error('Invalid challenge request');
   const now=clock();
   for(const [key,item] of pending) if(item.expiresAt<=now) pending.delete(key);
   if(pending.size>=10000) throw new Error('Challenge capacity reached');
   const nonce=randomBytes(32).toString('hex'),expiresAt=now+300000;
   const payer=address.toLowerCase();
   const message=['Crypto Project 2026 — wallet ownership only',origin,'Chain: 11155111','Address: '+payer,'Nonce: '+nonce,'Expires: '+new Date(expiresAt).toISOString(),'No transaction or spending authorization.'].join('\n');
   pending.set(nonce,{payer,sessionId,message,expiresAt});
   return {nonce,message,expiresAt};
  },
  async consume(nonce,signature,sessionId){
   const item=pending.get(nonce);
   if(!item||item.sessionId!==sessionId||item.expiresAt<=clock()||typeof signature!=='string'||!/^0x[0-9a-f]{130}$/i.test(signature)) return null;
   pending.delete(nonce);
   const recovered=await verifySignature(item.message,signature);
   return typeof recovered==='string'&&recovered.toLowerCase()===item.payer&&clock()<item.expiresAt?item.payer:null;
  }
 });
}
