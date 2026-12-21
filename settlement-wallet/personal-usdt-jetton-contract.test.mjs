import test from 'node:test';import assert from 'node:assert/strict';
import {inspectUsdtJettonContract} from './personal-public-watch.mjs';
import {USDT_MASTER} from '../wallet/ton-preview.mjs';
const owner='0:'+'42'.repeat(32),wallet='0:'+'43'.repeat(32);
test('read-only USDT master getter targets configured owner and checks returned contract status',async()=>{
 let calls=0;const fetcher=async url=>{calls++;const u=new URL(url);if(calls===1){assert.equal(u.origin,'https://tonapi.io');assert.ok(decodeURIComponent(u.pathname).includes(USDT_MASTER+'/methods/get_wallet_address'));assert.equal(u.searchParams.get('args'),owner);return Response.json({success:true,exit_code:0,decoded:{jetton_wallet_address:wallet}});}assert.equal(u.origin,'https://toncenter.com');assert.equal(u.searchParams.get('address'),wallet);return Response.json({accounts:[{address:wallet,status:'nonexist'}]});};
 assert.deepEqual(await inspectUsdtJettonContract(owner,fetcher),{address:wallet,state:'nonexist'});
 assert.equal(await inspectUsdtJettonContract(owner,async()=>Response.json({success:true,exit_code:0,decoded:{jetton_wallet_address:owner}})),null);
 assert.equal(await inspectUsdtJettonContract(owner,async()=>Response.json({success:false,exit_code:1})),null);
});
