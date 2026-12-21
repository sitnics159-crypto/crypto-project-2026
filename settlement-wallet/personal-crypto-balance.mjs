// One TON proof reads TON/USDT; an independent ETH proof reads native ETH. Never settlement funds.
import { normalizePublicRecipient } from './address-candidates.mjs';
import { USDT_MASTER, formatAtomic } from '../wallet/ton-preview.mjs';
import { readBoundedJson } from '../server/bounded-json.mjs';
const unavailable=asset=>({status:'unavailable',amount:null,asset,source:null,contributesToBalance:false});
const valid=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,35})$/.test(v);
export async function readPersonalCryptoBalance(proof,{fetcher=fetch}={}){
 const assets=proof?.asset==='ETH'?['ETH']:['TON','USDT'];
 const missing=()=>assets.map(unavailable);
 if(proof?.ownershipVerified!==true||proof.scope!=='personal_wallet_ownership_only'||proof.financialActivation!==false)return missing();
 return readPersonalPublicBalance(proof.asset,proof.rail,proof.address,{fetcher});
}
// Read-only observation; does not establish ownership or available funds.
export async function readPersonalPublicBalance(asset,rail,address,{fetcher=fetch,watchAbsentJetton=false}={}){
 const assets=asset==='ETH'?['ETH']:['TON','USDT'];
 const missing=()=>assets.map(unavailable);
 if(asset==='ETH'){
  try{
   const a=normalizePublicRecipient('ETH',rail,address);if(!a)return missing();
   const r=await fetcher('https://eth.blockscout.com/api/v2/addresses/'+a.identity,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)return missing();
   const body=await readBoundedJson(r,128*1024);
   const v=body?.coin_balance;if(body?.hash?.toLowerCase()!==a.identity||typeof v!=='string'||!/^(0|[1-9][0-9]{0,77})$/.test(v)||BigInt(v)>2n**256n-1n)return missing();
   const s=v.padStart(19,'0'),fraction=s.slice(-18).replace(/0+$/,'');const amount=BigInt(s.slice(0,-18)).toString()+(fraction?'.'+fraction:'');
   return [{status:'public_indexed',amount,asset:'ETH',source:'Blockscout Ethereum',observedAt:new Date().toISOString(),contributesToBalance:false}];
  }catch{return missing();}
 }
 if(asset!=='TON'||rail!=='ton-mainnet')return missing();
 const a=normalizePublicRecipient('TON','ton-mainnet',address);if(!a)return missing();
 async function read(asset){
  try{
   const native=asset==='TON';
   const query=native?new URLSearchParams({address:a.identity,include_boc:'false'}):new URLSearchParams({owner_address:a.identity,jetton_address:USDT_MASTER,limit:'2'});
   const url='https://toncenter.com/api/v3/'+(native?'accountStates?':'jetton/wallets?')+query;
   const r=await fetcher(url,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)return unavailable(asset);
   const body=await readBoundedJson(r,128*1024);
   const rows=native?body?.accounts:body?.jetton_wallets;
   if(!native&&watchAbsentJetton&&Array.isArray(rows)&&rows.length===0)return {...unavailable(asset),status:'empty_jetton_index'};
   if(!Array.isArray(rows)||rows.length!==1)return unavailable(asset);
   const row=rows[0];
   if(native?(row.address?.toLowerCase()!==a.identity||!['active','uninit','nonexist','frozen'].includes(row.status)):(row.owner?.toLowerCase()!==a.identity||row.jetton?.toLowerCase()!==USDT_MASTER))return unavailable(asset);
   if(!valid(row.balance))return unavailable(asset);
   return {status:'public_indexed',amount:formatAtomic(row.balance,native?9:6),asset,source:'TON Center',observedAt:new Date().toISOString(),contributesToBalance:false};
  }catch{return unavailable(asset);}
 }
 return Promise.all(assets.map(read));
}
