// Public indexed balances after proof, never a settlement/ledger balance.
import { normalizePublicRecipient } from './address-candidates.mjs';
import { USDT_MASTER } from '../wallet/ton-preview.mjs';
import { readBoundedJson } from '../server/bounded-json.mjs';
const valid=(v,n)=>typeof v==='string'&&new RegExp('^(0|[1-9][0-9]{0,'+(n-1)+'})$').test(v);
const fixed=(v,d)=>{const s=v.padStart(d+1,'0');const fraction=s.slice(-d).replace(/0+$/,'');return BigInt(s.slice(0,-d)).toString()+(fraction?'.'+fraction:'');};
export async function readPersonalCryptoBalance(proof,{fetcher=fetch}={}){
 const unavailable={status:'unavailable',amount:null,asset:proof?.asset??null,source:null,contributesToBalance:false};
 try{
  if(proof?.ownershipVerified!==true||proof.scope!=='personal_wallet_ownership_only'||proof.financialActivation!==false)return unavailable;
  const a=normalizePublicRecipient(proof.asset,proof.rail,proof.address);if(!a)return unavailable;
  let url,source;
  if(proof.asset==='ETH'){url='https://eth.blockscout.com/api/v2/addresses/'+a.identity;source='Blockscout Ethereum';}
  else if(proof.asset==='USDT'){url='https://toncenter.com/api/v3/jetton/wallets?'+new URLSearchParams({owner_address:a.identity,jetton_address:USDT_MASTER,limit:'2'});source='TON Center USDT';}
  else return unavailable;
  const r=await fetcher(url,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)return unavailable;
  const body=await readBoundedJson(r,128*1024);
  let value,d;
  if(proof.asset==='ETH'){
   if(body?.hash?.toLowerCase()!==a.identity||!valid(body.coin_balance,78)||BigInt(body.coin_balance)>2n**256n-1n)return unavailable;
   value=body.coin_balance;d=18;
  }else{
   const rows=body?.jetton_wallets;if(!Array.isArray(rows)||rows.length!==1)return unavailable;
   const row=rows[0];if(row.owner?.toLowerCase()!==a.identity||row.jetton?.toLowerCase()!==USDT_MASTER||!valid(row.balance,36))return unavailable;
   value=row.balance;d=6;
  }
  return {status:'public_indexed',amount:fixed(value,d),asset:proof.asset,source,observedAt:new Date().toISOString(),contributesToBalance:false};
 }catch{return unavailable;}
}
