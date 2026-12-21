// One TON ownership proof, two public indexed amounts; never settlement funds.
import { normalizePublicRecipient } from './address-candidates.mjs';
import { USDT_MASTER, formatAtomic } from '../wallet/ton-preview.mjs';
import { readBoundedJson } from '../server/bounded-json.mjs';
const unavailable=asset=>({status:'unavailable',amount:null,asset,source:null,contributesToBalance:false});
const valid=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,35})$/.test(v);
export async function readPersonalCryptoBalance(proof,{fetcher=fetch}={}){
 const assets=['TON','USDT'];
 const missing=()=>assets.map(unavailable);
 if(proof?.ownershipVerified!==true||proof.scope!=='personal_wallet_ownership_only'||proof.financialActivation!==false||proof.asset!=='TON'||proof.rail!=='ton-mainnet')return missing();
 const a=normalizePublicRecipient('TON','ton-mainnet',proof.address);if(!a)return missing();
 async function read(asset){
  try{
   const native=asset==='TON';
   const query=native?new URLSearchParams({address:a.identity,include_boc:'false'}):new URLSearchParams({owner_address:a.identity,jetton_address:USDT_MASTER,limit:'2'});
   const url='https://toncenter.com/api/v3/'+(native?'accountStates?':'jetton/wallets?')+query;
   const r=await fetcher(url,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)return unavailable(asset);
   const body=await readBoundedJson(r,128*1024);
   const rows=native?body?.accounts:body?.jetton_wallets;
   if(!Array.isArray(rows)||rows.length!==1)return unavailable(asset);
   const row=rows[0];
   if(native?(row.address?.toLowerCase()!==a.identity||!['active','uninit','nonexist','frozen'].includes(row.status)):(row.owner?.toLowerCase()!==a.identity||row.jetton?.toLowerCase()!==USDT_MASTER))return unavailable(asset);
   if(!valid(row.balance))return unavailable(asset);
   return {status:'public_indexed',amount:formatAtomic(row.balance,native?9:6),asset,source:'TON Center',observedAt:new Date().toISOString(),contributesToBalance:false};
  }catch{return unavailable(asset);}
 }
 return Promise.all(assets.map(read));
}
