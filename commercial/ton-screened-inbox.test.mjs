import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stageScreenedUsdt} from './ton-screened-inbox.mjs';
test('unverified receipt never writes to ledger',async()=>{
 const pool={connect(){throw Error('Unexpected database access');}};
 const input={channel:'ton',currency:'USDT',network:'mainnet',reference:'ab'.repeat(32),amount:'1000000'};
 assert.deepEqual(await stageScreenedUsdt(pool,input,'0:'+'cd'.repeat(32),{fetcher:async()=>new Response('',{status:503})}),{status:'unverified'});
});
