import test from 'node:test';
import assert from 'node:assert/strict';
import {createBlockscoutHandler} from '../server/blockscout-sepolia.mjs';
const path='/addresses/0x'+'1'.repeat(40);
const request=(suffix='',signal)=>new Request('http://localhost'+path+suffix,{signal});
test('ten identical public requests share one upstream start and expire after two seconds',async()=>{
 let time=10000, starts=0, calls=0;
 const handle=createBlockscoutHandler({apiKey:'fixture',now:()=>time,reserveStart:()=>{starts++;return true;},fetchUpstream:async()=>{calls++;return Response.json({fixture:true});}});
 const results=await Promise.all(Array.from({length:10},(_,i)=>handle(request('?utm_source='+i))));
 assert.equal(starts,1);assert.equal(calls,1);
 for(const r of results){assert.equal(r.status,200);assert.deepEqual(await r.json(),{fixture:true});}
 time+=1999;assert.equal((await handle(request())).status,200);assert.equal(calls,1);
 time+=1;assert.equal((await handle(request())).status,200);assert.equal(calls,2);
 assert.equal((await handle(request('?unexpected=1'))).status,400);
});
test('provider retry-after prevents new upstream requests without caching errors',async()=>{
 let time=10000,calls=0;
 const handle=createBlockscoutHandler({apiKey:'fixture',now:()=>time,fetchUpstream:async()=>++calls===1?new Response(null,{status:429,headers:{'retry-after':'3'}}):Response.json({ok:true})});
 assert.equal((await handle(request())).status,429);
 time+=1000;const retry=await handle(request('/token-balances'));assert.equal(retry.status,429);assert.equal(retry.headers.get('retry-after'),'2');assert.equal(calls,1);
 time+=2000;assert.equal((await handle(request('/token-balances'))).status,200);assert.equal(calls,2);
});
test('different requests still require a network reservation',async()=>{
 let starts=0,calls=0;
 const handle=createBlockscoutHandler({apiKey:'fixture',reserveStart:()=>++starts<=1,fetchUpstream:async()=>{calls++;return Response.json({ok:true});}});
 assert.equal((await handle(request())).status,200);
 assert.equal((await handle(request('/token-balances'))).status,429);
 assert.equal(calls,1);
});
