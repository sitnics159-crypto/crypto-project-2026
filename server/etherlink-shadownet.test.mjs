import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEtherlinkReader, ETHERLINK_SHADOWNET as network} from './etherlink-shadownet.mjs';
const H='0x'+'a'.repeat(64), B='0x'+'b'.repeat(64), A='0x'+'c'.repeat(40), D='0x'+'d'.repeat(40);
const tx={hash:H,from:A,to:D,value:'0xde0b6b3a7640001',blockHash:B,blockNumber:'0x2'};
const receipt={transactionHash:H,from:A,to:D,blockHash:B,blockNumber:'0x2',status:'0x1',gasUsed:'0x5208',effectiveGasPrice:'0x3b9aca00'};
function setup(overrides={}, {failHttp=false,wrongId=false}={}) {
 const calls=[];
 const results={eth_chainId:'0x1f34f',eth_getTransactionByHash:tx,eth_getTransactionReceipt:receipt,eth_getBlockByHash:{hash:B,number:'0x2',timestamp:'0x1'},eth_getBalance:'0xde0b6b3a7640001',...overrides};
 // Derive the expected chain quantity from the documented decimal ID.
 if (!Object.hasOwn(overrides,'eth_chainId')) results.eth_chainId='0x'+network.chainId.toString(16);
 const reader=createEtherlinkReader({fetchImpl:async(url,options)=>{
  assert.equal(url,network.rpc); assert.equal(options.redirect,'error');
  const q=JSON.parse(options.body); calls.push(q);
  assert.ok(Object.hasOwn(results,q.method),'unexpected method');
  return Response.json({jsonrpc:'2.0',id:wrongId?q.id+1:q.id,result:results[q.method]},{status:failHttp?429:200});
 }});
 return {reader,calls};
}
test('correct chain, exact amount, receipt fee, timestamp and no finality claim',async()=>{
 const {reader,calls}=setup(); const r=await reader.readTransaction(H);
 assert.equal(r.status,'included_success');assert.equal(r.declaredValue,'1.000000000000000001');assert.equal(r.fee,'0.000021');assert.equal(r.timestamp,'1970-01-01T00:00:01.000Z');assert.equal(r.finality,'not_verified');assert.equal(r.currency,'XTZ');assert.equal(r.testnet,true);
 assert.deepEqual(calls.map(x=>x.method),['eth_chainId','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getBlockByHash']);
});
test('wrong chain fails closed before lookup',async()=>{const {reader,calls}=setup({eth_chainId:'0x1'});await assert.rejects(reader.readTransaction(H),/Unexpected Etherlink network/);assert.equal(calls.length,1)});
test('invalid hash and address never contact RPC',async()=>{const {reader,calls}=setup();await assert.rejects(reader.readTransaction('bad'));await assert.rejects(reader.readBalance('bad'));assert.equal(calls.length,0)});
test('not found is not success',async()=>{const {reader}=setup({eth_getTransactionByHash:null});assert.equal((await reader.readTransaction(H)).status,'not_found')});
test('pending is not included',async()=>{const {reader}=setup({eth_getTransactionByHash:{...tx,blockHash:null,blockNumber:null},eth_getTransactionReceipt:null});const r=await reader.readTransaction(H);assert.equal(r.status,'pending');assert.equal(r.fee,null)});
test('missing included receipt is explicitly unavailable',async()=>{const {reader}=setup({eth_getTransactionReceipt:null});assert.equal((await reader.readTransaction(H)).status,'receipt_unavailable')});
test('failed execution does not claim transfer success',async()=>{const {reader}=setup({eth_getTransactionReceipt:{...receipt,status:'0x0'}});assert.equal((await reader.readTransaction(H)).status,'included_failed')});
test('missing gas price does not invent fee',async()=>{const {reader}=setup({eth_getTransactionReceipt:{...receipt,effectiveGasPrice:null}});assert.equal((await reader.readTransaction(H)).fee,null)});
test('mismatched receipt rejected',async()=>{const {reader}=setup({eth_getTransactionReceipt:{...receipt,blockHash:H}});await assert.rejects(reader.readTransaction(H),/Inconsistent receipt/)});
test('mismatched block rejected',async()=>{const {reader}=setup({eth_getBlockByHash:{hash:H,number:'0x2',timestamp:'0x1'}});await assert.rejects(reader.readTransaction(H),/Inconsistent block/)});
test('exact read-only XTZ balance',async()=>{const {reader,calls}=setup();assert.equal((await reader.readBalance(A)).balance,'1.000000000000000001');assert.deepEqual(calls[1].params,[A,'latest'])});
test('malformed quantity rejected',async()=>{const {reader}=setup({eth_getBalance:'0x00'});await assert.rejects(reader.readBalance(A),/Invalid RPC quantity/)});
test('HTTP rate limit not interpreted as missing data',async()=>{const {reader}=setup({}, {failHttp:true});await assert.rejects(reader.readTransaction(H),/RPC unavailable/)});
test('mismatched JSON-RPC id rejected',async()=>{const {reader}=setup({}, {wrongId:true});await assert.rejects(reader.readBalance(A),/Invalid RPC response/)});
