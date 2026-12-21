import { normalizePublicRecipient } from './address-candidates.mjs';
import { readPersonalPublicBalance } from './personal-crypto-balance.mjs';
import { readBoundedJson } from '../server/bounded-json.mjs';
import { readEthereumRpcBalance } from '../server/wallet-public-rpc.mjs';
import { parseTonAccount, parseToken, USDT_MASTER } from '../wallet/ton-preview.mjs';
// Server-configured public addresses only. Do not expose addresses in HTML or claim custody.
const unavailable=asset=>({asset,status:'unavailable',amount:null,contributesToBalance:false});
async function btc(address,fetcher){
 const a=normalizePublicRecipient('BTC','bitcoin-mainnet',address);
 if(!a)return unavailable('BTC');
 try {
  const r=await fetcher('https://mempool.space/api/address/'+a.address,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok)return unavailable('BTC');
  const body=await readBoundedJson(r,128*1024);
  const f=body?.chain_stats?.funded_txo_sum,s=body?.chain_stats?.spent_txo_sum;
  if(body?.address!==a.address||!Number.isSafeInteger(f)||!Number.isSafeInteger(s)||f<s||s<0)return unavailable('BTC');
  const n=BigInt(f)-BigInt(s),str=n.toString().padStart(9,'0'),frac=str.slice(-8).replace(/0+$/,'');
  return {asset:'BTC',status:'public_indexed',amount:BigInt(str.slice(0,-8)).toString()+(frac?'.'+frac:''),source:'mempool.space confirmed UTXO',observedAt:new Date().toISOString(),contributesToBalance:false};
 }catch{return unavailable('BTC');}
}
// Log fixed source and status codes only; no wallet address, balance or provider body.
const usdtDiagnostic=(source,reason)=>{try{console.info(JSON.stringify({event:'personal_usdt_watch',source,reason}));}catch{}};
const observation=(asset,amount,source)=>({asset,status:'public_indexed',amount,source,observedAt:new Date().toISOString(),contributesToBalance:false});
async function watchEth(address,fetcher){
 const a=normalizePublicRecipient('ETH','ethereum-mainnet',address);
 if(!a)return [unavailable('ETH')];
 const primary=await readPersonalPublicBalance('ETH','ethereum-mainnet',address,{fetcher});
 if(primary[0]?.status==='public_indexed')return primary;
 try {
  const {address:returned,wei}=await readEthereumRpcBalance(fetcher,a.identity);
  if(returned!==a.identity)return primary;
  const s=wei.padStart(19,'0'),fraction=s.slice(-18).replace(/0+$/,'');
  return [observation('ETH',BigInt(s.slice(0,-18)).toString()+(fraction?'.'+fraction:''),'Ethereum RPC (PublicNode)')];
 }catch{return primary;}
}
// A getter computes the expected contract; no deploy or transaction is sent.
// The returned address is an informational contract identifier, never a payment address.
export async function inspectUsdtJettonContract(owner,fetcher=fetch){
 try{
  const getter='https://tonapi.io/v2/blockchain/accounts/'+encodeURIComponent(USDT_MASTER)+'/methods/get_wallet_address?'+new URLSearchParams({args:owner});
  const read=async url=>{const r=await fetcher(url,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('upstream');return readBoundedJson(r,128*1024);};
  const result=await read(getter);
  const wallet=result?.decoded?.jetton_wallet_address??result?.decoded?.jettonWalletAddress;
  if(result?.success!==true||result.exit_code!==0||typeof wallet!=='string'||!/^0:[a-f0-9]{64}$/.test(wallet)||wallet===owner||wallet===USDT_MASTER||/^0:0{64}$/.test(wallet))throw Error('invalid_getter');
  let state='unavailable';
  try{
   const data=await read('https://toncenter.com/api/v3/accountStates?'+new URLSearchParams({address:wallet,include_boc:'false'}));
   if(Array.isArray(data?.accounts)&&data.accounts.length===1&&data.accounts[0].address?.toLowerCase()===wallet&&['active','uninit','nonexist','frozen'].includes(data.accounts[0].status))state=data.accounts[0].status;
  }catch{}
  // The index may omit undeployed accounts entirely. Verify the exact
  // derived address via TonAPI rather than interpreting absence as zero.
  if(state==='unavailable'){
   try{
    const data=await read('https://tonapi.io/v2/accounts/'+encodeURIComponent(wallet));
    if(data?.address?.toLowerCase()===wallet&&['active','uninit','nonexist','frozen'].includes(data.status))state=data.status;
   }catch{}
  }
  return {address:wallet,state};
 }catch{return null;}
}
async function watchTon(address,fetcher){
 const a=normalizePublicRecipient('TON','ton-mainnet',address);
 if(!a)return [unavailable('TON'),unavailable('USDT')];
 const primary=await readPersonalPublicBalance('TON','ton-mainnet',address,{fetcher,watchAbsentJetton:true});
 return Promise.all(primary.map(async item=>{
  if(item.asset==='USDT')usdtDiagnostic('TON Center',item.status==='public_indexed'?'indexed':item.status==='empty_jetton_index'?'empty_index':'unavailable');
  if(item.status==='public_indexed')return item;
  const missing=unavailable(item.asset);
  try{
   const base='https://tonapi.io/v2/accounts/'+encodeURIComponent(a.identity);
   const url=item.asset==='TON'?base:base+'/jettons/'+encodeURIComponent(USDT_MASTER);
   const r=await fetcher(url,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!r.ok){
    if(item.asset==='USDT'&&item.status==='empty_jetton_index'&&[400,404].includes(r.status)){
     const error=await readBoundedJson(r,4096);
     if(error?.error===`account ${a.identity} has no jetton wallet ${USDT_MASTER}`){usdtDiagnostic('TonAPI','no_wallet_confirmed');const jettonContract=await inspectUsdtJettonContract(a.identity,fetcher);if(jettonContract&&['active','frozen'].includes(jettonContract.state))return {...missing,jettonContract};return {...observation('USDT','0','TON Center + TonAPI'),status:'public_no_token_wallet',...(jettonContract?{jettonContract}:{})};}
    }
    if(item.asset==='USDT')usdtDiagnostic('TonAPI','http_'+r.status);
    return missing;
   }
   const body=await readBoundedJson(r,128*1024);
   const amount=item.asset==='TON'?parseTonAccount(body,a.identity):parseToken(body);
   if(item.asset==='USDT')usdtDiagnostic('TonAPI','indexed');
   return observation(item.asset,amount,'TonAPI');
  }catch{if(item.asset==='USDT')usdtDiagnostic('TonAPI','transport_or_invalid_response');return missing;}
 }));
}
export function createPersonalWatchReader(env,{fetcher=fetch}={}){
 const eth=env.PERSONAL_WALLET_WATCH_ETH?.trim(),ton=env.PERSONAL_WALLET_WATCH_TON?.trim(),bitcoin=env.PERSONAL_WALLET_WATCH_BTC?.trim();
 return async()=> (await Promise.all([
  eth?watchEth(eth,fetcher):[],
  ton?watchTon(ton,fetcher):[],
  bitcoin?btc(bitcoin,fetcher):[]
 ])).flat();
}
