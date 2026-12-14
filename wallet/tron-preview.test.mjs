import test from 'node:test';
import assert from 'node:assert/strict';
import {readTronUsdt, USDT, OWNER} from './tron-preview.mjs';
const mock = data => async url => {assert.equal(url,'https://api.trongrid.io/v1/accounts/'+OWNER);return {ok:true,json:async()=>data};};
test('exact USDT amount without Ethereum', async()=>assert.deepEqual(await readTronUsdt(mock({success:true,data:[{trc20:[{[USDT]:'12345678901234567890'}]}]})),{status:'available',atomic:'12345678901234567890',balance:'12345678901234.567890'}));
test('missing account or token is not zero',async()=>{for(const data of [[],[{trc20:[]}],[{trc20:[{[USDT]:123}]}]])assert.equal((await readTronUsdt(mock({success:true,data}))).status,'unavailable');});
test('explicit zero and network failure',async()=>{assert.equal((await readTronUsdt(mock({success:true,data:[{trc20:[{[USDT]:'0'}]}]}))).balance,'0.000000');assert.equal((await readTronUsdt(async()=>({ok:false,status:429}))).status,'unavailable');});

test('TRON fallback requires exact holder and contract and preserves zero',async()=>{
 const seen=[];
 const result=await readTronUsdt(async url=>{seen.push(url);if(seen.length===1)return new Response('',{status:503});return Response.json({trc20_tokens:[{holder_address:OWNER,contract_address:USDT,balance:'0'}]});});
 assert.equal(result.balance,'0.000000');assert.equal(seen.length,2);
});
test('TRON provider rate limit never triggers fallback',async()=>{
 let calls=0;const r=await readTronUsdt(async()=>{calls++;return new Response('',{status:429});});assert.equal(calls,1);assert.equal(r.status,'unavailable');
});
test('TRON fallback rejects unrelated holder and malformed balance',async()=>{
 for(const row of [{holder_address:'other',contract_address:USDT,balance:'0'},{holder_address:OWNER,contract_address:USDT,balance:'bad'}]){
 let calls=0;const result=await readTronUsdt(async()=>++calls===1?new Response('',{status:503}):Response.json({trc20_tokens:[row]}));assert.equal(result.status,'unavailable');}
});
