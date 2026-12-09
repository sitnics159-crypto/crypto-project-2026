import {normalizeTokenBalances} from '../token-balances.mjs';
import {previewAddress} from './address-preview.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
export async function readPublicTokens(network,address,{fetcher=globalThis.fetch,signal}={}){
 const p=previewAddress(network,address);
 if(network!=='ethereum'&&network!=='sepolia')throw Error('Unsupported token network');
 const route=network==='ethereum'?'mainnet':'sepolia';
 const deadline=AbortSignal.timeout(12000);
 const requestSignal=signal?AbortSignal.any([signal,deadline]):deadline;
 requestSignal.throwIfAborted();
 const response=await fetcher('https://crypto-project-2026.onrender.com/api/'+route+'/addresses/'+p.address+'/token-balances',{signal:requestSignal,credentials:'omit',redirect:'error',cache:'no-store',headers:{Accept:'application/json'}});
 if(!response.ok){await response.body?.cancel();throw Error('Token balances unavailable');}
 const result=normalizeTokenBalances(await readBoundedJson(response));
 requestSignal.throwIfAborted();
 return {...result,testnet:p.testnet};
}
