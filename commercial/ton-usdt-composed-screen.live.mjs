import assert from 'node:assert/strict';
import {readBoundedJson} from '../server/bounded-json.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
import {screenUsdtTransfer} from './ton-usdt-composed-screen.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function pacedFetch(url,options){
 for(let i=0;i<3;i++){
 await sleep(i===0?1500:3000*i);
 const r=await fetch(url,options);
 console.log('Public API',new URL(url).hostname,new URL(url).pathname.replace(/[0-9a-f]{64}/gi,'[hash]').replace(/\/accounts\/[^/]+/,'/accounts/[owner]'),r.status);
 if(![429,502,503,504].includes(r.status)||i===2)return r;
 await r.body?.cancel();
 }
}
const u=new URL('https://toncenter.com/api/v3/jetton/transfers');
u.search=new URLSearchParams({jetton_master:USDT_MASTER,end_utime:String(Math.floor(Date.now()/1000)-120),limit:'20'});
const r=await pacedFetch(u,{redirect:'error',signal:AbortSignal.timeout(15000)});
assert.ok(r.ok,'Public transfer index unavailable');
const data=await readBoundedJson(r);
const eligible=data.jetton_transfers.filter(t=>t.transaction_aborted===false&&/^0:[0-9a-f]{64}$/i.test(t.destination)&&t.jetton_master?.toLowerCase()===USDT_MASTER&&/^[1-9][0-9]{0,35}$/.test(t.amount)&&typeof t.transaction_hash==='string'&&Buffer.from(t.transaction_hash,'base64').length===32);
assert.ok(eligible.length,'No eligible historical USDT transfer');
let passed=false;
for(const t of eligible.slice(0,5)){
const input={channel:'ton',currency:'USDT',network:'mainnet',reference:Buffer.from(t.transaction_hash,'base64').toString('hex'),amount:t.amount};
const owner=t.destination.toLowerCase();
if(await screenUsdtTransfer(input,owner,{fetcher:pacedFetch})!=='candidate')continue;
assert.equal(await screenUsdtTransfer({...input,amount:(BigInt(input.amount)+1n).toString()},owner,{fetcher:pacedFetch}),'unverified');
passed=true;break;
}
assert.ok(passed,'No fully verified candidate among five historical transfers');
console.log('Composed public USDT screening passed; modified amount rejected; no credit authorization.');
