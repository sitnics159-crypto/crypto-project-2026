import {previewAddress} from './address-preview.mjs';
import {formatWei} from './balance.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
const validAddress=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{40}$/.test(x);
const validHash=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{64}$/.test(x);
export async function readPublicHistory(network,address,{fetcher=globalThis.fetch,signal}={}){
 const p=previewAddress(network,address);
 if(!['ethereum','sepolia'].includes(network))throw Error('Unsupported history network');
 const route=network==='ethereum'?'mainnet':'sepolia';
 const timeout=AbortSignal.timeout(12000), requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
 requestSignal.throwIfAborted();
 const response=await fetcher('https://crypto-project-2026.onrender.com/api/'+route+'/addresses/'+address+'/transactions',{signal:requestSignal,redirect:'error',credentials:'omit',cache:'no-store',headers:{Accept:'application/json'}});
 if(!response.ok){await response.body?.cancel();throw Error('History unavailable');}
 const data=await readBoundedJson(response);
 requestSignal.throwIfAborted();
 if(!Array.isArray(data?.items)||!Object.hasOwn(data,'next_page_params'))throw Error('Invalid history');
 const rows=[],seen=new Set(),q=address.toLowerCase();
 let incomplete=false;
 for(const t of data.items){
  const from=t?.from?.hash,to=t?.to?.hash??null;
  if(!validHash(t?.hash)||!validAddress(from)||(to!==null&&!validAddress(to))||(from.toLowerCase()!==q&&to?.toLowerCase()!==q)||seen.has(t.hash.toLowerCase())){incomplete=true;continue;}
  seen.add(t.hash.toLowerCase());
  let value=null;try{value=formatWei(t.value);}catch{incomplete=true;}
  rows.push({hash:t.hash,from,to,value,direction:from.toLowerCase()===q?(to?.toLowerCase()===q?'self':'out'):'in',status:['ok','error'].includes(t.status)?t.status:'unknown',timestamp:typeof t.timestamp==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(t.timestamp)?t.timestamp:null,explorer:p.explorer.split('/address/')[0]+'/tx/'+t.hash});
 }
 return {rows,incomplete,hasMore:data.next_page_params!==null,testnet:p.testnet};
}
