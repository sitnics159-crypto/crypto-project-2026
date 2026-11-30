import {randomBytes} from 'node:crypto';
import {createEthereumWalletChallenges} from './payment-wallet-verifier.mjs';

export async function createWalletSessions({origin,clock=Date.now,paymentService}){
 const challenges=await createEthereumWalletChallenges({origin,clock});
 const sessions=new Map();
 function get(id){
  const s=sessions.get(id);
  if(!s||s.expiresAt<=clock()){sessions.delete(id);return null;}
  return s;
 }
 function create(){
  for(const [id,s] of sessions) if(s.expiresAt<=clock()) sessions.delete(id);
  if(sessions.size>=10000) throw new Error('Session capacity reached');
  const id=randomBytes(32).toString('hex');
  sessions.set(id,{expiresAt:clock()+900000,payer:null});
  return id;
 }
 return Object.freeze({
  create,
  issue(id,address){
   const s=get(id);
   if(!s||s.payer) throw new Error('Invalid session');
   return challenges.issue(address,id);
  },
  async authenticate(id,nonce,signature){
   const s=get(id);
   if(!s||s.payer) return null;
   const payer=await challenges.consume(nonce,signature,id);
   if(!payer||get(id)!==s||s.payer) return null;
   sessions.delete(id);
   const authenticatedId=create();
   sessions.get(authenticatedId).payer=payer;
   return authenticatedId;
  },
  revoke(id){sessions.delete(id);},
  async confirm(id,invoiceId,hash){
   const s=get(id);
   if(!s?.payer) return false;
   return paymentService.confirmForPayer(invoiceId,hash,s.payer);
  }
 });
}
