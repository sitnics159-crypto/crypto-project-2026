import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {screenTonReceipt} from './ton-index-screening.mjs';
import {lookupTonRecipient} from './ton-recipient-source.mjs';
import {checkUsdtWalletIdentity} from './ton-usdt-wallet-identity.mjs';
import {checkUsdtAmount} from './ton-usdt-amount.mjs';
import {checkTonConfirmationDepth} from './ton-confirmation-depth.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
// Screening only. Never returns finalized or credited.
export async function screenUsdtTransfer(input,owner,{fetcher=fetch}={}){
 try{
 const snapshot=Object.freeze({...input}),r=normalizeReceipt(snapshot);
 if(r.channel!=='ton'||!/^0:[0-9a-f]{64}$/.test(owner))return 'unverified';
 const options={fetcher};
 if(await screenTonReceipt(snapshot,owner,options)!=='candidate')return 'unverified';
 const url=new URL('https://toncenter.com/api/v3/transactions');
 url.search=new URLSearchParams({hash:snapshot.reference.toLowerCase(),limit:'2'});
 const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok){await response.body?.cancel();return 'unverified';}
 const d=await readBoundedJson(response);
 if(d.transactions?.length!==1)return 'unverified';
 const tx=d.transactions[0];
 if(tx.hash!==Buffer.from(snapshot.reference,'hex').toString('base64')||tx.description?.aborted!==false)return 'unverified';
 const msgs=tx.out_msgs.filter(m=>/^0:[0-9a-f]{64}$/i.test(m.destination)&&Number(m.opcode)===0x178d4519);
 if(msgs.length!==1)return 'unverified';
 const m=msgs[0],wallet=m.destination.toLowerCase(),message=Buffer.from(m.hash,'base64').toString('hex');
 if(!/^[0-9a-f]{64}$/.test(message)||!await checkUsdtWalletIdentity(owner,wallet,options))return 'unverified';
 const t=await lookupTonRecipient(message,wallet,options);
 if(!t||!await checkUsdtAmount(Buffer.from(t.hash,'base64').toString('hex'),wallet,message,r.amount,options)||!await checkTonConfirmationDepth(t,options))return 'unverified';
 return 'candidate';
 }catch{return 'unverified';}
}
