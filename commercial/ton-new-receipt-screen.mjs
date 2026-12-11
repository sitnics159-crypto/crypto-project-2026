import {readBoundedJson} from '../server/bounded-json.mjs';
import {screenUsdtTransfer} from './ton-usdt-composed-screen.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
export const OWNER='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8';
// Earliest eligible time, not a proof of ownership or financial purpose.
export const CUTOFF=Date.parse('2026-12-10T14:23:02Z')/1000;
export function selectCandidates(data,now){
 if(!Number.isSafeInteger(now)||now<CUTOFF||!Array.isArray(data?.jetton_transfers)||data.jetton_transfers.length>100)throw Error('Invalid index');
 const seen=new Map();
 for(const t of data.jetton_transfers){
  if(t?.destination?.toLowerCase()!==OWNER||t.jetton_master?.toLowerCase()!==USDT_MASTER||t.transaction_aborted!==false)continue;
  if(!Number.isSafeInteger(t.transaction_now)||t.transaction_now<CUTOFF||t.transaction_now>now)continue;
  if(typeof t.amount!=='string'||!/^[1-9][0-9]{0,35}$/.test(t.amount)||typeof t.transaction_hash!=='string'||! /^[A-Za-z0-9+/]{43}=$/.test(t.transaction_hash))throw Error('Invalid indexed transfer');
  const bytes=Buffer.from(t.transaction_hash,'base64');
  if(bytes.length!==32||bytes.toString('base64')!==t.transaction_hash)throw Error('Invalid hash');
  const reference=bytes.toString('hex');
  const row={channel:'ton',currency:'USDT',network:'mainnet',reference,amount:t.amount,receivedAt:t.transaction_now};
  const old=seen.get(reference);
  if(old&&(old.amount!==row.amount||old.receivedAt!==row.receivedAt))throw Error('Conflicting indexed transfer');
  seen.set(reference,row);
 }
 return [...seen.values()];
}
export async function screenNewReceipts({fetcher=fetch,screen=screenUsdtTransfer,now=Math.floor(Date.now()/1000)}={}){
 const u=new URL('https://toncenter.com/api/v3/jetton/transfers');
 u.search=new URLSearchParams({owner_address:OWNER,jetton_master:USDT_MASTER,direction:'in',start_utime:String(CUTOFF),limit:'100'});
 const response=await fetcher(u.toString(),{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Index unavailable');
 const data=await readBoundedJson(response);
 const rows=selectCandidates(data,now), screened=[];
 for(const row of rows.slice(0,5))screened.push({...row,status:await screen(row,OWNER,{fetcher})==='candidate'?'candidate':'unverified'});
 return {status:'screened_only',complete:false,indexLimitReached:data.jetton_transfers.length===100,remaining:Math.max(0,rows.length-5),rows:screened};
}
