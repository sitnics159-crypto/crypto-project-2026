import {readBoundedJson} from '../server/bounded-json.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
// Indexed wallet identity only; not proof of historical credit or finality.
export async function checkUsdtWalletIdentity(owner,wallet,{fetcher=fetch}={}){
 const raw=/^0:[0-9a-f]{64}$/;
 if(!raw.test(owner)||!raw.test(wallet))return false;
 try{
  const url='https://tonapi.io/v2/accounts/'+encodeURIComponent(owner)+'/jettons/'+encodeURIComponent(USDT_MASTER);
  const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{accept:'application/json'}});
  if(!response.ok){await response.body?.cancel();return false;}
  const data=await readBoundedJson(response);
  return data.wallet_address?.address===wallet&&data.jetton?.address===USDT_MASTER&&data.jetton?.decimals===6;
 }catch{return false;}
}
