import assert from 'node:assert/strict';
import {screenTonReceipt,USDT_MASTER} from './ton-index-screening.mjs';
const url=new URL('https://toncenter.com/api/v3/jetton/transfers');
url.search=new URLSearchParams({jetton_master:USDT_MASTER,limit:'20'});
// Pace anonymous requests and retry only transient HTTP failures.
let last=0;
async function pacedFetch(url,options){
 for(let attempt=0;attempt<3;attempt++){
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,1500-(Date.now()-last))));
  last=Date.now();
  const response=await fetch(url,options);
  if(![429,502,503,504].includes(response.status)||attempt===2)return response;
  console.log('Transient TON HTTP status:',response.status);
  await response.body?.cancel();
  await new Promise(resolve=>setTimeout(resolve,3000*(attempt+1)));
 }
}
const response=await pacedFetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
assert.ok(response.ok,'TON index unavailable');
const data=await response.json();
const t=data.jetton_transfers?.find(t=>t.transaction_aborted===false&&/^0:[0-9a-f]{64}$/i.test(t.destination)&&t.jetton_master?.toLowerCase()===USDT_MASTER&&/^[1-9][0-9]{0,35}$/.test(t.amount)&&typeof t.transaction_hash==='string'&&Buffer.from(t.transaction_hash,'base64').length===32);
assert.ok(t,'No suitable public transfer');
const input={channel:'ton',currency:'USDT',network:'mainnet',reference:Buffer.from(t.transaction_hash,'base64').toString('hex'),amount:t.amount};
assert.equal(await screenTonReceipt(input,t.destination,{fetcher: pacedFetch}),'candidate');
assert.equal(await screenTonReceipt({...input,amount:(BigInt(input.amount)+1n).toString()},t.destination,{fetcher: pacedFetch}),'unverified');
console.log('Public USDT indexed candidate matched; wrong amount rejected. No funds moved.');
