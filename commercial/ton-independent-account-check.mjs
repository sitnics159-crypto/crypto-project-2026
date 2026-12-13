import {readBoundedJson} from '../server/bounded-json.mjs';
// Independent indexed cross-check, not a cryptographic proof of finality.
export async function crossCheckTonRecipient(hash,recipient,messageHash,{fetcher=fetch}={}){
 const h=/^[0-9a-f]{64}$/;
 if(!h.test(hash)||!h.test(messageHash)||!/^0:[0-9a-f]{64}$/.test(recipient))return false;
 try{
  const response=await fetcher('https://tonapi.io/v2/blockchain/transactions/'+hash,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{accept:'application/json'}});
  if(!response.ok){await response.body?.cancel();return false;}
  const t=await readBoundedJson(response);
  return t.hash===hash&&t.account?.address===recipient&&t.success===true&&t.aborted===false&&t.in_msg?.hash===messageHash&&t.in_msg?.destination?.address===recipient&&t.in_msg?.bounced===false;
 }catch{return false;}
}
