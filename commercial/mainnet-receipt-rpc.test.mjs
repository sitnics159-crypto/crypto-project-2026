import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyMainnetReceipt,readVerifiedMainnetReceipt} from './mainnet-receipt-rpc.mjs';
const hash='0x'+'ab'.repeat(32),blockHash='0x'+'cd'.repeat(32),to='0x'+'12'.repeat(20);
const input={channel:'ethereum',currency:'ETH',amount:'100',reference:hash,chainId:1};
test('read-only RPC evidence and failure',async()=>{
 const values=['0x1',{hash,to,value:'0x64',input:'0x',blockNumber:'0x10',blockHash},{transactionHash:hash,to,status:'0x1',blockNumber:'0x10',blockHash},{number:'0x11'},{number:'0x10',hash:blockHash,timestamp:'0x6553f100'}];
 let i=0;
 const fetcher=async(url,options)=>{assert.equal(url,'https://ethereum-rpc.publicnode.com');const q=JSON.parse(options.body);assert.match(q.method,/^eth_(chainId|getTransactionByHash|getTransactionReceipt|getBlockByNumber)$/);return new Response(JSON.stringify({jsonrpc:'2.0',id:q.id,result:values[i++]}));};
 assert.equal(await verifyMainnetReceipt(input,to,{fetcher}),true);
 i=0;
 assert.deepEqual(await readVerifiedMainnetReceipt(input,to,{fetcher}),{reference:hash,recipient:to,amount:'100',paidAt:'2023-11-14T22:13:20.000Z'});
 i=0; delete values[4].timestamp;
 assert.equal(await readVerifiedMainnetReceipt(input,to,{fetcher}),false);
 assert.equal(await verifyMainnetReceipt(input,to,{fetcher:async()=>{throw Error('offline');}}),false);
});

test('reject malformed and oversized RPC responses',async()=>{
 for(const body of ['{',JSON.stringify({jsonrpc:'2.0',id:1,result:'x'.repeat(5*1024*1024)})]){
  assert.equal(await verifyMainnetReceipt(input,to,{fetcher:async()=>new Response(body)}),false);
 }
});
