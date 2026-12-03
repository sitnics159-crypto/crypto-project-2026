import {readBoundedJson} from '../server/bounded-json.mjs';
// Indexed evidence only; not cryptographic finality or authorization to credit.
export async function lookupTonRecipient(messageHash,recipient,{fetcher=fetch}={}){
 if(!/^[0-9a-f]{64}$/.test(messageHash)||!/^0:[0-9a-f]{64}$/i.test(recipient))return null;
 try{
  const url=new URL('https://toncenter.com/api/v3/transactionsByMessage');
  url.search=new URLSearchParams({msg_hash:messageHash,direction:'in',limit:'2'});
  const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{accept:'application/json'}});
  if(!response.ok){await response.body?.cancel();return null;}
  const data=await readBoundedJson(response);
  if(!Array.isArray(data.transactions)||data.transactions.length!==1)return null;
  const t=data.transactions[0],m=t.in_msg;
  if(t.account?.toLowerCase()!==recipient.toLowerCase()||m?.destination?.toLowerCase()!==recipient.toLowerCase()||m.hash!==Buffer.from(messageHash,'hex').toString('base64')||m.bounced!==false||t.description?.aborted!==false||t.description?.compute_ph?.success!==true||!Number.isSafeInteger(t.mc_block_seqno)||t.mc_block_seqno<=0||t.emulated===true)return null;
  return t;
 }catch{return null;}
}
