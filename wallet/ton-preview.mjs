// Public indexed data only. Never credits a financial ledger.
export const TON_OWNER='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8';
export const TON_RECEIVE='UQDquureq0bhyvYztcq22PmTn_WkBVptzyoPT-VMQ3wkyFDm';
export const USDT_MASTER='0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe';
const raw=/^0:[0-9a-f]{64}$/;
export function formatAtomic(v,d){
 if(typeof v!=='string'||!/^\d{1,36}$/.test(v)||![6,9].includes(d))throw Error('Invalid amount');
 const s=v.padStart(d+1,'0'), fraction=s.slice(-d).replace(/0+$/,'');
 return BigInt(s.slice(0,-d)).toString()+(fraction?'.'+fraction:'');
}
function atomicString(value){
 if(typeof value==='string')return value;
 if(Number.isSafeInteger(value)&&value>=0)return String(value);
 throw Error('Invalid atomic amount');
}
export function parseTonAccount(a,owner=TON_OWNER){
 if(a?.address?.toLowerCase()!==owner||!['active','uninit','nonexist','frozen'].includes(a.status))throw Error('Invalid account');
 return formatAtomic(atomicString(a.balance),9);
}
export function parseToken(data){
 if(data?.jetton?.address!==USDT_MASTER||![6,'6'].includes(data.jetton.decimals)||!raw.test(data.wallet_address?.address??''))throw Error('Invalid token identity');
 return formatAtomic(atomicString(data.balance),6);
}
export function parseIncoming(data){
 if(!Array.isArray(data?.jetton_transfers)||data.jetton_transfers.length>20)throw Error('Invalid transfers');
 return data.jetton_transfers.filter(t=>t.destination?.toLowerCase()===TON_OWNER&&t.jetton_master?.toLowerCase()===USDT_MASTER&&t.transaction_aborted===false).map(t=>{
  if(!Number.isSafeInteger(t.transaction_now)||t.transaction_now<0||t.transaction_now>4102444800||typeof t.transaction_hash!=='string'||! /^[A-Za-z0-9+/]{43}=$/.test(t.transaction_hash))throw Error('Invalid transfer');
  return {amount:formatAtomic(t.amount,6),time:new Date(t.transaction_now*1000).toISOString(),hash:t.transaction_hash};
 });
}
async function get(url,fetcher,timeout=12000){
 const r=await fetcher(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('HTTP_'+r.status);
 const body=await r.text();
 if(body.length>500000)throw Error('Response too large');
 return JSON.parse(body);
}
export async function readTonPreview({fetcher=fetch,server=false}={}){
 const report=(source,error)=>{if(server)console.warn(JSON.stringify({event:'ton_preview_upstream_failure',source,reason:/^HTTP_\d{3}$/.test(error?.message)?error.message:error?.name==='TimeoutError'?'TIMEOUT':error?.name==='TypeError'?'NETWORK_OR_FORMAT':'INVALID_RESPONSE'}));};
 if(!server && typeof window!=='undefined' && location.origin==='https://crypto-project-2026.onrender.com') return get('/api/wallet/ton',fetcher,30000);
 const account='https://tonapi.io/v2/accounts/'+encodeURIComponent(TON_OWNER);
 const query=new URLSearchParams({owner_address:TON_OWNER,jetton_master:USDT_MASTER,direction:'in',limit:'20'});
 const requests=[
 get(account,fetcher).then(parseTonAccount).catch(error=>{report('tonapi_account',error);return get('https://toncenter.com/api/v3/accountStates?'+new URLSearchParams({address:TON_OWNER}),fetcher).then(d=>{const a=d.accounts?.find(x=>x.address?.toLowerCase()===TON_OWNER);if(!a)throw Error('Account unavailable');return formatAtomic(atomicString(a.balance),9);});}),
 get(account+'/jettons/'+encodeURIComponent(USDT_MASTER),fetcher).then(parseToken).catch(error=>{report('tonapi_usdt',error);return get('https://toncenter.com/api/v3/jetton/wallets?'+new URLSearchParams({owner_address:TON_OWNER,jetton_address:USDT_MASTER,limit:'2'}),fetcher).then(d=>{const rows=d.jetton_wallets;if(!Array.isArray(rows)||rows.length>1)throw Error('Token wallet unavailable');if(rows.length===0)return '0';const w=rows[0];if(w.owner?.toLowerCase()!==TON_OWNER||w.jetton?.toLowerCase()!==USDT_MASTER)throw Error('Invalid token identity');return formatAtomic(atomicString(w.balance),6);});}),
 get('https://toncenter.com/api/v3/jetton/transfers?'+query,fetcher).then(parseIncoming)
 ];
 const [ton,usdt,incoming]=await Promise.allSettled(requests);
 for(const [source,result] of [['toncenter_account',ton],['toncenter_usdt',usdt],['toncenter_transfers',incoming]])if(result.status==='rejected')report(source,result.reason);
 return {ton:ton.status==='fulfilled'?ton.value:null,usdt:usdt.status==='fulfilled'?usdt.value:null,incoming:incoming.status==='fulfilled'?incoming.value:null};
}
