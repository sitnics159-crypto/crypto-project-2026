import {previewAddress} from './address-preview.mjs';
import {normalizeTokenBalance} from './tokens.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
const addr=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{40}$/.test(x);
export async function readTransfers(network,address,filter='all',{fetcher=globalThis.fetch,signal}={}){
 const p=previewAddress(network,address);
 if(!['ethereum','sepolia'].includes(network)||!['all','in','out'].includes(filter))throw Error('Unsupported query');
 const url=new URL('https://crypto-project-2026.onrender.com/api/'+(network==='ethereum'?'mainnet':'sepolia')+'/addresses/'+address+'/token-transfers');
 url.searchParams.set('type','ERC-20');
 if(filter!=='all')url.searchParams.set('filter',filter==='in'?'to':'from');
 const timeout=AbortSignal.timeout(12000),s=signal?AbortSignal.any([signal,timeout]):timeout;
 s.throwIfAborted();
 const response=await fetcher(url.href,{signal:s,credentials:'omit',redirect:'error',cache:'no-store'});
 if(!response.ok){await response.body?.cancel();throw Error('Transfers unavailable');}
 const data=await readBoundedJson(response);s.throwIfAborted();
 if(!Array.isArray(data?.items)||!Object.hasOwn(data,'next_page_params'))throw Error('Invalid response');
 const rows=[],seen=new Set(),q=address.toLowerCase();let incomplete=false;
 for(const t of data.items){
  if(t?.token?.type!=='ERC-20')continue;
  const from=t.from?.hash,to=t.to?.hash,h=t.transaction_hash,i=t.log_index;
  if(!addr(from)||!addr(to)||typeof h!=='string'||!/^0x[0-9a-fA-F]{64}$/.test(h)||!((typeof i==='number'&&Number.isSafeInteger(i)&&i>=0)||(typeof i==='string'&&/^[0-9]{1,20}$/.test(i)))){incomplete=true;continue;}
  const f=from.toLowerCase()===q,v=to.toLowerCase()===q;
  if(!f&&!v){incomplete=true;continue;}
  const direction=f&&v?'self':f?'out':'in';
  if(filter!=='all'&&direction!==filter)continue;
  const key=h.toLowerCase()+':'+BigInt(i).toString();
  if(seen.has(key)){incomplete=true;continue;}
  seen.add(key);
  const token=normalizeTokenBalance({token:{...t.token,decimals:t.total?.decimals??t.token.decimals},value:t.total?.value});
  if(!token){incomplete=true;continue;}
  if(token.amount===null)incomplete=true;
  rows.push({...token,hash:h,direction,from,to,explorer:p.explorer.split('/address/')[0]+'/tx/'+h});
 }
 return {rows,incomplete,hasMore:data.next_page_params!==null,testnet:p.testnet};
}
