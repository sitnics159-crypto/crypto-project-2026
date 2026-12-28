import test from 'node:test';
import assert from 'node:assert/strict';
import {BTC_SCOPE,parseBtcAmount,validateBtcAddress,submitBtcTransfer,assertBtcSession} from './personal-btc-transfer.mjs';
const owner='1BoatSLRHtKNngkdXEeobR76b53LETtpyT',recipient='3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy';
test('BTC decimal conversion is exact and rejects invalid values',()=>{
 assert.equal(parseBtcAmount('0.00000001'),1n);assert.equal(parseBtcAmount('1.23456789'),123456789n);
 for(const val of ['0','-1','1e-8','0.000000001','21000000.00000001','NaN'])assert.throws(()=>parseBtcAmount(val));
});
test('mainnet address checksum and network',async()=>{
 assert.equal(await validateBtcAddress(owner),owner);assert.equal(await validateBtcAddress(recipient),recipient);
 const segwit='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
 assert.equal(await validateBtcAddress(segwit),segwit);
 for(const bad of [owner.slice(0,-1)+'U','tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',segwit.slice(0,-1)+'5','BC1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'])await assert.rejects(validateBtcAddress(bad));
});
test('send uses only confirmed account and mainnet with exact satoshis',async()=>{
 let recorded;const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}}),invokeMethod:async request=>{recorded=request;return {txid:'f'.repeat(64)};}};
 assert.equal(await submitBtcTransfer(client,owner,recipient,'0.00001234'),'f'.repeat(64));
 assert.deepEqual(recorded,{scope:BTC_SCOPE,request:{method:'sendTransfer',params:{recipients:[{address:recipient,amount:'1234'}],account:{address:owner}}}});
});
test('mismatched owner or invalid destination never invokes transfer',async()=>{
 let calls=0;const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+recipient]}}}),invokeMethod:async()=>{calls++;}};
 await assert.rejects(assertBtcSession(client,owner));await assert.rejects(submitBtcTransfer(client,owner,recipient,'1'));
 await assert.rejects(submitBtcTransfer(client,owner,owner,'1'));await assert.rejects(submitBtcTransfer(client,owner,'bad','1'));assert.equal(calls,0);
});
test('no TXID is never considered success',async()=>{
 const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}}),invokeMethod:async()=>({})};
 await assert.rejects(submitBtcTransfer(client,owner,recipient,'1'),/unknown_result/);
});