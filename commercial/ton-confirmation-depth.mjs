import {readBoundedJson} from '../server/bounded-json.mjs';
// Indexed depth is a screening gate, NOT cryptographic finality.
export async function checkTonConfirmationDepth(transaction,{fetcher=fetch}={}){
 const seq=transaction?.mc_block_seqno;
 if(!Number.isSafeInteger(seq)||seq<=0||transaction.emulated===true||transaction.description?.aborted!==false)return false;
 try{
 const r=await fetcher('https://toncenter.com/api/v3/masterchainInfo',{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok){await r.body?.cancel();return false;}
 const d=await readBoundedJson(r),last=d.last;
 return last?.workchain===-1&&Number.isSafeInteger(last.seqno)&&last.seqno-seq>=12;
 }catch{return false;}
}
