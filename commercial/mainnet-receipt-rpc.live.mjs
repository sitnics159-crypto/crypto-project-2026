import assert from 'node:assert/strict';
import {verifyMainnetReceipt} from './mainnet-receipt-rpc.mjs';
let id=0;
async function rpc(method,params){
 const requestId=++id;
 const r=await fetch('https://ethereum-rpc.publicnode.com',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}),signal:AbortSignal.timeout(15000)});
 assert.ok(r.ok);const d=await r.json();assert.equal(d.id,requestId);assert.ok(!d.error&&d.result);return d.result;
}
assert.equal(await rpc('eth_chainId',[]),'0x1');
const block=await rpc('eth_getBlockByNumber',['finalized',true]);
let verified=false;
for(const tx of block.transactions.filter(t=>t.to&&t.input==='0x'&&BigInt(t.value)>0n).slice(0,10)){
 const receipt=await rpc('eth_getTransactionReceipt',[tx.hash]);
 if(receipt.status!=='0x1')continue;
 const input={channel:'ethereum',currency:'ETH',amount:BigInt(tx.value).toString(),reference:tx.hash,chainId:1};
 assert.equal(await verifyMainnetReceipt(input,tx.to),true);
 assert.equal(await verifyMainnetReceipt({...input,amount:(BigInt(tx.value)+1n).toString()},tx.to),false);
 console.log('Finalized public receipt verified; wrong amount rejected; block '+block.number);
 verified=true;break;
}
assert.ok(verified,'No suitable finalized transfer found');
