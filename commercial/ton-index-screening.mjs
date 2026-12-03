import {readBoundedJson} from '../server/bounded-json.mjs';
import {normalizeReceipt} from './dual-channel-receipts.mjs';
// Screening only: indexed sender-side transfers are not proof of final recipient credit.
export const USDT_MASTER='0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe';
export async function screenTonReceipt(input,recipient,{fetcher=fetch}={}){
 try{
  const r=normalizeReceipt(input);
  if(r.channel!=='ton'||!/^0:[0-9a-f]{64}$/i.test(recipient))return 'unverified';
  const url=new URL('https://toncenter.com/api/v3/jetton/transfers');
  url.search=new URLSearchParams({owner_address:recipient,jetton_master:USDT_MASTER,direction:'in',limit:'100'});
  const response=await fetcher(url.toString(),{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok){await response.body?.cancel();return 'unavailable';}
  const data=await readBoundedJson(response);
  if(!Array.isArray(data.jetton_transfers))return 'unavailable';
  const matches=data.jetton_transfers.filter(t=>t.transaction_hash===Buffer.from(input.reference,'hex').toString('base64'));
  if(matches.length!==1)return 'unverified';
  const t=matches[0];
  return t.transaction_aborted===false&&t.destination?.toLowerCase()===recipient.toLowerCase()&&t.jetton_master?.toLowerCase()===USDT_MASTER&&t.amount===r.amount?'candidate':'unverified';
 }catch{return 'unavailable';}
}
