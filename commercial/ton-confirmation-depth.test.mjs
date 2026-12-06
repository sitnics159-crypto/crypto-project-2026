import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkTonConfirmationDepth} from './ton-confirmation-depth.mjs';
test('indexed depth gate fails closed',async()=>{
 const tx={mc_block_seqno:100,description:{aborted:false}};
 const check=(seq,t=tx,workchain=-1)=>checkTonConfirmationDepth(t,{fetcher:async()=>new Response(JSON.stringify({last:{seqno:seq,workchain}}))});
 assert.equal(await check(112),true);
 for(const n of [99,100,111,'112',null])assert.equal(await check(n),false);
 assert.equal(await check(112,{...tx,emulated:true}),false);
 assert.equal(await check(112,{...tx,description:{aborted:true}}),false);
 assert.equal(await check(112,tx,0),false);
 assert.equal(await checkTonConfirmationDepth(tx,{fetcher:async()=>new Response('',{status:503})}),false);
});
