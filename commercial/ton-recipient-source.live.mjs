import assert from 'node:assert/strict';
import {lookupTonRecipient} from './ton-recipient-source.mjs';
import {readBoundedJson} from '../server/bounded-json.mjs';
let last=0;
async function paced(url,options){
 for(let i=0;i<3;i++){
  await new Promise(r=>setTimeout(r,Math.max(0,1500-(Date.now()-last))));last=Date.now();
  const res=await fetch(url,options);
  if(![429,502,503,504].includes(res.status)||i===2)return res;
  await res.body?.cancel();await new Promise(r=>setTimeout(r,3000*(i+1)));
 }
}
const response=await paced('https://toncenter.com/api/v3/transactions?workchain=0&limit=100',{redirect:'error',signal:AbortSignal.timeout(10000)});
assert.ok(response.ok);
const data=await readBoundedJson(response);
console.log('Candidate count:',data.transactions.length);
const predicates={
 account:t=>/^0:[0-9a-f]{64}$/ii.test(t.account),
 destination:t=>t.in_msg?.destination===t.account,
 source:t=>!!t.in_msg?.source,
 bounced:t=>t.in_msg?.bounced===false,
 aborted:t=>t.description?.aborted===false,
 compute:t=>t.description?.compute_ph?.success===true,
 masterchain:t=>t.mc_block_seqno>0,
 hash:t=>typeof t.in_msg?.hash==='string'&&Buffer.from(t.in_msg.hash,'base64').length===32
};
console.log('Schema diagnostics:',JSON.stringify(Object.fromEntries(Object.entries(predicates).map(([k,p])=>[k,data.transactions.filter(p).length]))));
console.log('Field types:',JSON.stringify(data.transactions.slice(0,3).map(t=>({account:typeof t.account,descriptionKeys:Object.keys(t.description??{}),computeKeys:Object.keys(t.description?.compute_ph??{}),masterchain:typeof t.mc_block_seqno,bounced:typeof t.in_msg?.bounced}))));
const t=data.transactions.find(t=>/^0:[0-9a-f]{64}$/i.test(t.account)&&t.in_msg?.destination===t.account&&t.in_msg?.source&&t.in_msg.bounced===false&&t.description?.aborted===false&&t.description?.compute_ph?.success===true&&t.mc_block_seqno>0&&typeof t.in_msg.hash==='string'&&Buffer.from(t.in_msg.hash,'base64').length===32);
assert.ok(t,'No eligible public recipient transaction in workchain 0');
const hash=Buffer.from(t.in_msg.hash,'base64').toString('hex');
const found=await lookupTonRecipient(hash,t.account,{fetcher:paced});
assert.ok(found,'Recipient lookup failed');assert.equal(found.hash,t.hash);
assert.equal(await lookupTonRecipient(hash,'0:'+'00'.repeat(32),{fetcher:paced}),null);
console.log('Public recipient transaction matched; wrong recipient rejected; no funds moved.');
