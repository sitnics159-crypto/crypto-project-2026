import test from 'node:test';
import assert from 'node:assert/strict';
import {readTronUsdt, USDT, OWNER} from './tron-preview.mjs';
const mock = data => async url => {assert.equal(url,'https://api.trongrid.io/v1/accounts/'+OWNER);return {ok:true,json:async()=>data};};
test('exact USDT amount without Ethereum', async()=>assert.deepEqual(await readTronUsdt(mock({success:true,data:[{trc20:[{[USDT]:'12345678901234567890'}]}]})),{status:'available',atomic:'12345678901234567890',balance:'12345678901234.567890'}));
test('missing account or token is not zero',async()=>{for(const data of [[],[{trc20:[]}],[{trc20:[{[USDT]:123}]}]])assert.equal((await readTronUsdt(mock({success:true,data}))).status,'unavailable');});
test('explicit zero and network failure',async()=>{assert.equal((await readTronUsdt(mock({success:true,data:[{trc20:[{[USDT]:'0'}]}]}))).balance,'0.000000');assert.equal((await readTronUsdt(async()=>({ok:false,status:429}))).status,'unavailable');});

test('TRON constant fallback requests only balanceOf on the fixed contract and preserves exact zero',async()=>{
 let calls=0;
 const result=await readTronUsdt(async(url,opts)=>{
  if(++calls===1)return new Response('',{status:503});
  assert.equal(url,'https://api.trongrid.io/walletsolidity/triggerconstantcontract');
  assert.equal(opts.method,'POST');
  assert.equal(opts.redirect,'error');
  assert.deepEqual(JSON.parse(opts.body),{owner_address:OWNER,contract_address:USDT,function_selector:'balanceOf(address)',parameter:'000000000000000000000000846479ebcdc8e5d9cb962653d317c23f8cbfce659',visible:true});
  return Response.json({result:{result:true},constant_result:['0'.repeat(64)]});
 });
 assert.equal(result.balance,'0.000000');assert.equal(calls,2);
});
test('TRON provider rate limit never triggers fallback',async()=>{
 let calls=0;const r=await readTronUsdt(async()=>{calls++;return new Response('',{status:429});});assert.equal(calls,1);assert.equal(r.status,'unavailable');
});
test('TRON constant fallback rejects failed or malformed results',async()=>{
 for(const body of [{result:{result:false},constant_result:['0'.repeat(64)]},{result:{result:true},constant_result:['bad']},{result:{result:true},constant_result:[]}]){
 let calls=0;const result=await readTronUsdt(async()=>++calls===1?new Response('',{status:503}):Response.json(body));assert.equal(result.status,'unavailable');}
});
test('TRON constant fallback preserves nonzero precision',async()=>{
 let calls=0;const result=await readTronUsdt(async()=>++calls===1?new Response('',{status:503}):Response.json({result:{result:true},constant_result:[(12345678901234567890n).toString(16).padStart(64,'0')]}));
 assert.equal(result.balance,'12345678901234.567890');
});
