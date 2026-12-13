import assert from 'node:assert/strict';
import {readBoundedJson} from '../server/bounded-json.mjs';
import {checkTonConfirmationDepth} from './ton-confirmation-depth.mjs';
async function get(path){
 const r=await fetch('https://toncenter.com/api/v3/'+path,{redirect:'error',signal:AbortSignal.timeout(15000)});
 assert.ok(r.ok,'Public index HTTP '+r.status);return readBoundedJson(r);
}
const info=await get('masterchainInfo');
assert.equal(info.last.workchain,-1);
assert.ok(Number.isSafeInteger(info.last.seqno));
await new Promise(r=>setTimeout(r,1500));
const data=await get('transactions?workchain=0&end_utime='+Math.floor(Date.now()/1000-600)+'&limit=20');
const t=data.transactions.find(t=>Number.isSafeInteger(t.mc_block_seqno)&&t.mc_block_seqno>0&&info.last.seqno-t.mc_block_seqno>=12&&t.description?.aborted===false&&t.emulated!==true);
assert.ok(t,'No eligible historical transaction');
await new Promise(r=>setTimeout(r,1500));
assert.equal(await checkTonConfirmationDepth(t),true);
await new Promise(r=>setTimeout(r,1500));
assert.equal(await checkTonConfirmationDepth({...t,mc_block_seqno:info.last.seqno+10000}),false);
console.log('Public historical transaction passed indexed depth gate; future block rejected. Not cryptographic finality.');
