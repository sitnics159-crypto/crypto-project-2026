// Internal wallet normalization adapted from the existing project token-balances module.
// Pure normalization of public Blockscout token balance records.
export function normalizeTokenBalance(item) {
  const token = item?.token;
  if (!token || token.type !== 'ERC-20') return null;
  const address = token.address_hash;
  if (typeof address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(address)) return null;
  const raw = item.value;
  const decimals = token.decimals;
  let amount = null;
  if (typeof raw === 'string' && /^[0-9]{1,78}$/.test(raw) &&
      (typeof decimals === 'string' || typeof decimals === 'number') &&
      /^[0-9]{1,3}$/.test(String(decimals)) && Number(decimals) <= 255) {
    const d = Number(decimals), value = BigInt(raw), base = 10n ** BigInt(d);
    if (value <= (1n << 256n) - 1n) {
      const fraction = (value % base).toString().padStart(d, '0').replace(/0+$/, '');
      amount = String(value / base) + (fraction ? '.' + fraction : '');
    }
  }
  return { address, symbol: typeof token.symbol === 'string' ? token.symbol.slice(0, 80) : '', name: typeof token.name === 'string' ? token.name.slice(0, 160) : '', amount };
}

// Circle's native Ethereum Mainnet USDC; never identify tokens by symbol.
// https://developers.circle.com/stablecoins/usdc-contract-addresses
export const ETHEREUM_USDC_CONTRACT='0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
export function ethereumUsdcAmount(items){
  const matches=items.filter(item=>typeof item?.token?.address_hash==='string'&&item.token.address_hash.toLowerCase()===ETHEREUM_USDC_CONTRACT);
  // No row in a paginated/filtered index is NOT evidence of a zero balance.
  if(matches.length!==1||String(matches[0].token.decimals)!=='6')return null;
  return normalizeTokenBalance(matches[0])?.amount??null;
}

// Blockscout token-balances returns an array, not transfer history.
export function normalizeTokenBalances(payload) {
  if (!Array.isArray(payload)) throw new TypeError('Invalid token balances response');
  const balances = [], positions = new Map();
  let incomplete = false;
  for (const item of payload) {
    if (item?.token?.type !== 'ERC-20') { if (!item?.token?.type) incomplete = true; continue; }
    const balance = normalizeTokenBalance(item);
    if (!balance) { incomplete = true; continue; }
    const key = balance.address.toLowerCase();
    if (positions.has(key)) {
      incomplete = true;
      const index = positions.get(key);
      if (balances[index].amount === null && balance.amount !== null) balances[index] = balance;
      continue;
    }
    positions.set(key, balances.length);
    if (balance.amount === null) incomplete = true;
    balances.push(balance);
  }
  return { balances, incomplete };
}


import {previewAddress} from './address-preview.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
export async function readPublicTokens(network,address,{fetcher=globalThis.fetch,signal}={}){
 const p=previewAddress(network,address);
 if(network!=='ethereum'&&network!=='sepolia')throw Error('Unsupported token network');
 const route=network==='ethereum'?'mainnet':'sepolia';
 const deadline=AbortSignal.timeout(network==='ethereum'?40000:12000);
 const requestSignal=signal?AbortSignal.any([signal,deadline]):deadline;
 requestSignal.throwIfAborted();
 const response=await fetcher('https://crypto-project-2026.onrender.com/api/'+route+'/addresses/'+p.address+'/token-balances',{signal:requestSignal,credentials:'omit',redirect:'error',cache:'no-store',headers:{Accept:'application/json'}});
 if(!response.ok){await response.body?.cancel();throw Error('Token balances unavailable');}
 const payload=await readBoundedJson(response);
 const paged=network==='ethereum' && !Array.isArray(payload);
 if(paged && (!Array.isArray(payload?.items)||!Object.hasOwn(payload,'next_page_params')))throw new TypeError('Invalid token page');
 const result=normalizeTokenBalances(paged?payload.items:payload);
 if(paged && (payload.next_page_params!==null || payload.incomplete===true || payload.source==='ethereum-rpc'))result.incomplete=true;
 requestSignal.throwIfAborted();
 return {...result,testnet:p.testnet,...(network==='ethereum'?{usdcAmount:ethereumUsdcAmount(paged?payload.items:payload)}:{}),...(paged && payload.source==='ethereum-rpc'?{source:'ethereum-rpc'}:{})};
}
