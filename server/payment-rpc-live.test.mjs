import {test} from 'node:test';
import assert from 'node:assert/strict';
test('live Sepolia RPC chain and latest block', {skip:!process.env.PAYMENT_RPC_URL}, async()=>{
 const url=new URL(process.env.PAYMENT_RPC_URL);
 assert.equal(url.protocol,'https:');
 for(const [method,params] of [['eth_chainId',[]],['eth_blockNumber',[]]]){
 const response=await fetch(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
 assert.equal(response.ok,true);
 const body=await response.json();
 assert.equal(body.id,1);
 assert.match(body.result,/^0x[0-9a-f]+$/i);
 if(method==='eth_chainId')assert.equal(BigInt(body.result),11155111n);
 else assert.ok(BigInt(body.result)>0n);
 }
});
