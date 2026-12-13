import assert from 'node:assert/strict';
import {screenNativeTon} from './ton-native-candidate.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
let last=0;
async function paced(url,opts){
 for(let i=0;i<3;i++){
  await new Promise(r=>setTimeout(r,Math.max(0,1500-(Date.now()-last))));last=Date.now();
  const res=await fetch(url,opts);
  if(![429,502,503,504].includes(res.status)||i===2)return res;
  await res.body?.cancel();await new Promise(r=>setTimeout(r,3000*(i+1)));
 }
}
const res=await paced('https://toncenter.com/api/v3/transactions?workchain=0&limit=100',{redirect:'error',signal:AbortSignal.timeout(10000)});
assert.ok(res.ok);
const data=await readBoundedJson(res);
const t=data.transactions.find(t=>/^0:[0-9a-f]{64}$/i.test(t.account)&&t.in_msg?.destination===t.account&&/^0:[0-9a-f]{64}$/i.test(t.in_msg?.source)&&t.in_msg.bounced===false&&t.description?.aborted===false&&t.description?.destroyed===false&&t.description?.compute_ph?.success===true&&t.description?.action?.success===true&&t.mc_block_seqno>0&&typeof t.in_msg.value==='string'&&/^[1-9][0-9]{0,35}$/.test(t.in_msg.value)&&typeof t.in_msg.hash==='string'&&Buffer.from(t.in_msg.hash,'base64').length===32);
assert.ok(t,'No eligible native inbound candidate');
const input={messageHash:Buffer.from(t.in_msg.hash,'base64').toString('hex'),amount:t.in_msg.value};
assert.equal(await screenNativeTon(input,t.account,{fetcher:paced}),true);
assert.equal(await screenNativeTon({...input,amount:String(BigInt(input.amount)+1n)},t.account,{fetcher:paced}),false);
console.log('Indexed native TON gross amount matched; wrong amount rejected; no funds moved.');
