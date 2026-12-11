import test from 'node:test';
import assert from 'node:assert/strict';
import {readTronUsdt, USDT, OWNER} from './tron-preview.mjs';
const mock = data => async url => {assert.equal(url,'https://api.trongrid.io/v1/accounts/'+OWNER);return {ok:true,json:async()=>data};};
test('exact USDT amount without Ethereum', async()=>assert.deepEqual(await readTronUsdt(mock({success:true,data:[{trc20:[{[USDT]:'12345678901234567890'}]}]})),{status:'available',atomic:'12345678901234567890',balance:'12345678901234.567890'}));
test('missing account or token is not zero',async()=>{for(const data of [[],[{trc20:[]}],[{trc20:[{[USDT]:123}]}]])assert.equal((await readTronUsdt(mock({success:true,data}))).status,'unavailable');});
test('explicit zero and network failure',async()=>{assert.equal((await readTronUsdt(mock({success:true,data:[{trc20:[{[USDT]:'0'}]}]}))).balance,'0.000000');assert.equal((await readTronUsdt(async()=>({ok:false,status:429}))).status,'unavailable');});
