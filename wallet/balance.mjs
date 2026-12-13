import {previewAddress} from './address-preview.mjs';
import {createEtherlinkReader} from '../server/etherlink-shadownet.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
export function formatWei(value){
 if(typeof value!=='string'||! /^(0|[1-9][0-9]{0,77})$/.test(value)||BigInt(value)>2n**256n-1n)throw Error('Invalid balance');
 const n=BigInt(value), scale=10n**18n, tail=(n%scale).toString().padStart(18,'0').replace(/0+$/,'');
 return (n/scale).toString()+(tail?'.'+tail:'');
}
export async function readPublicBalance(network,address,{fetcher=globalThis.fetch,signal}={}){
 const p=previewAddress(network,address);
 signal?.throwIfAborted();
 const boundedFetch=(url,options={})=>fetcher(url,{...options,signal:signal?AbortSignal.any([signal,options.signal??AbortSignal.timeout(12000)]):options.signal??AbortSignal.timeout(12000)});
 if(network==='shadownet'){
  const r=await createEtherlinkReader({fetchImpl:boundedFetch}).readBalance(address);
  signal?.throwIfAborted();
  return {amount:r.balance,currency:'XTZ',source:'Etherlink public RPC',testnet:true};
 }
 const route=network==='ethereum'?'mainnet':'sepolia';
 try {
 const response=await boundedFetch('https://crypto-project-2026.onrender.com/api/'+route+'/addresses/'+p.address,{redirect:'error',credentials:'omit',cache:'no-store'});
 if(!response.ok){await response.body?.cancel();throw Error('Balance unavailable');}
 const data=await readBoundedJson(response);
 if(typeof data.hash!=='string'||data.hash.toLowerCase()!==address.toLowerCase())throw Error('Unexpected address');
 signal?.throwIfAborted();
 return {amount:formatWei(data.coin_balance),currency:'ETH',source:'Powered by Blockscout',testnet:p.testnet};
 } catch(error) {
 signal?.throwIfAborted();
 if(network!=='ethereum'||p.address.toLowerCase()!=='0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59')throw error;
 const r=await boundedFetch('https://crypto-project-2026.onrender.com/api/wallet/ethereum-owner',{credentials:'omit',redirect:'error',cache:'no-store'});
 if(!r.ok)throw Error('Balance unavailable');
 const data=await readBoundedJson(r);
 if(data.address?.toLowerCase()!==p.address.toLowerCase())throw Error('Unexpected address');
 return {amount:formatWei(data.wei),currency:'ETH',source:'PublicNode RPC',testnet:false};
 }
}
