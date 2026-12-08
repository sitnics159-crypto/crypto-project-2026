import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSandboxRpc} from './sepolia-payment-rpc.mjs';
const hash='0x'+'a'.repeat(64), blockHash='0x'+'b'.repeat(64);
const data={eth_chainId:'0xaa36a7',eth_getTransactionByHash:{hash,blockHash,from:'0x'+'2'.repeat(40),to:'0x'+'1'.repeat(40),input:'0x',value:'0x64'},eth_getTransactionReceipt:{transactionHash:hash,blockHash,blockNumber:'0x10',status:'0x1'},eth_getBlockByNumber:{hash:blockHash,timestamp:'0x2'},eth_blockNumber:'0x1b'};
const adapter=(patch={})=>createSandboxRpc('https://rpc.example',async(url,opts)=>({ok:true,json:async()=>({id:1,result:({...data,...patch})[JSON.parse(opts.body).method]})}));
test('RPC verifies native transfer and rejects wrong chain or noncanonical block',async()=>{
 assert.equal((await adapter()(hash)).confirmations,12);
 await assert.rejects(adapter({eth_chainId:'0x1'})(hash));
 await assert.rejects(adapter({eth_getBlockByNumber:{hash:'wrong'}})(hash));
 await assert.rejects(adapter({eth_getTransactionReceipt:null})(hash));
 assert.throws(()=>createSandboxRpc('http://rpc.example'));
});

test('RPC rejects missing or malformed sender',async()=>{
 for(const from of [undefined,'bad','0x'+'0'.repeat(40)]) await assert.rejects(adapter({eth_getTransactionByHash:{...data.eth_getTransactionByHash,from}})(hash),/Invalid native transfer/);
});
