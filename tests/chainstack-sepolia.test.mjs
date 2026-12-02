import test from 'node:test';
import assert from 'node:assert/strict';
import {createSepoliaRpc} from '../server/chainstack-sepolia.mjs';
const endpoint='https://rpc.example.invalid/secret';
function mock(chain='0xaa36a7'){
 const calls=[];
 const fetchImpl=async(url,options)=>{
  const request=JSON.parse(options.body);calls.push(request.method);
  assert.equal(options.redirect,'error');
  return Response.json({jsonrpc:'2.0',id:1,result:request.method==='eth_chainId'?chain:'0x10'});
 };
 return {calls,fetchImpl};
}
test('disabled without configuration',()=>assert.equal(createSepoliaRpc(),null));
test('reject insecure endpoint',()=>assert.throws(()=>createSepoliaRpc({endpoint:'http://example.invalid'})));
test('Sepolia read',async()=>{
 const m=mock(),rpc=createSepoliaRpc({endpoint,fetchImpl:m.fetchImpl});
 assert.equal(await rpc.read('eth_blockNumber'),'0x10');
 assert.deepEqual(m.calls,['eth_chainId','eth_blockNumber']);
});
test('reject mainnet',async()=>{
 const m=mock('0x1'),rpc=createSepoliaRpc({endpoint,fetchImpl:m.fetchImpl});
 await assert.rejects(rpc.read('eth_blockNumber'),/Unexpected RPC network/);
 assert.deepEqual(m.calls,['eth_chainId']);
});
test('reject writes',async()=>{
 const m=mock(),rpc=createSepoliaRpc({endpoint,fetchImpl:m.fetchImpl});
 await assert.rejects(rpc.read('eth_sendRawTransaction',['0x00']),/Unsupported RPC request/);
 assert.deepEqual(m.calls,['eth_chainId']);
});
test('sanitize upstream errors',async()=>{
 const rpc=createSepoliaRpc({endpoint,fetchImpl:async()=>{throw new Error(endpoint)}});
 await assert.rejects(rpc.verifyNetwork(),{message:'Sepolia RPC request failed'});
});

test('reject oversized RPC response',async()=>{
 const rpc=createSepoliaRpc({endpoint,fetchImpl:async()=>new Response('x'.repeat(4*1024*1024+1))});
 await assert.rejects(rpc.verifyNetwork(),{message:'Sepolia RPC request failed'});
});

test('reject malformed RPC parameters before forwarding requested method',async()=>{
 const m=mock(),rpc=createSepoliaRpc({endpoint,fetchImpl:m.fetchImpl});
 for(const [method,params] of [['eth_blockNumber',[1]],['eth_chainId',[1]],['eth_getBalance',['0x12','latest']],['eth_getBalance',['0x'+'a'.repeat(40),'0x00']],['eth_getTransactionByHash',['0x12']],['eth_getTransactionReceipt',[{}]]]){
  await assert.rejects(rpc.read(method,params),/Unsupported RPC request/);
 }
 assert.deepEqual(m.calls,Array(6).fill('eth_chainId'));
});
test('accept valid balance and transaction parameters',async()=>{
 const m=mock(),rpc=createSepoliaRpc({endpoint,fetchImpl:m.fetchImpl});
 assert.equal(await rpc.read('eth_getBalance',['0x'+'a'.repeat(40),'latest']),'0x10');
 assert.equal(await rpc.read('eth_getTransactionByHash',['0x'+'b'.repeat(64)]),'0x10');
 assert.equal(await rpc.read('eth_getTransactionReceipt',['0x'+'b'.repeat(64)]),'0x10');
});
