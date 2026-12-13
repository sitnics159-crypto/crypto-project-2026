import {readBoundedJson} from '../server/bounded-json.mjs';
// Indexed evidence only, not authorization to credit.
export async function checkUsdtAmount(hash,wallet,message,amount,{fetcher=fetch}={}){
 const h=/^[0-9a-f]{64}$/;
 if(!h.test(hash)||!h.test(message)||!/^0:[0-9a-f]{64}$/.test(wallet)||typeof amount!=='string'||! /^[1-9][0-9]{0,35}$/.test(amount))return false;
 try{
 const r=await fetcher('https://tonapi.io/v2/blockchain/transactions/'+hash,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok){await r.body?.cancel();return false;}
 const t=await readBoundedJson(r),m=t.in_msg;
 return t.hash===hash&&t.account?.address===wallet&&t.success===true&&t.aborted===false&&m?.hash===message&&m.destination?.address===wallet&&m.bounced===false&&m.op_code==='0x178d4519'&&m.decoded_body?.amount===amount;
 }catch{return false;}
}
