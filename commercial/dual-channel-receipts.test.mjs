import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReceipt,createReceiptRegistry} from './dual-channel-receipts.mjs';
const fiat={channel:'paynet',currency:'EUR',amount:'1500',reference:'test-123'};
const eth={channel:'ethereum',currency:'ETH',amount:'1000000000000000',reference:'0x'+'ab'.repeat(32),chainId:1};
test('both channels remain unverified',()=>{for(const x of [fiat,eth])assert.equal(normalizeReceipt(x).status,'unverified');});
test('duplicate and conflicting receipts',()=>{const r=createReceiptRegistry();assert.equal(r.record(fiat),r.record(fiat));assert.throws(()=>r.record({...fiat,amount:'1501'}));assert.equal(r.record(eth),r.record({...eth,reference:'0x'+'AB'.repeat(32)}));});
test('reject invalid amounts, currencies and chains',()=>{for(const x of [{...fiat,amount:'0'},{...fiat,amount:1},{...fiat,currency:'ETH'},{...eth,chainId:11155111},{...eth,reference:'fake'}])assert.throws(()=>normalizeReceipt(x));});

test('TON receipts remain unverified and deduplicate canonical transaction hashes',()=>{const x={channel:'ton',currency:'USDT',amount:'1000000',reference:'ab'.repeat(32),network:'mainnet'};const r=createReceiptRegistry();assert.equal(r.record(x).status,'unverified');assert.equal(r.record(x),r.record({...x,reference:x.reference.toUpperCase()}));assert.throws(()=>r.record({...x,amount:'2'}));assert.throws(()=>normalizeReceipt({...x,network:'testnet'}));assert.throws(()=>normalizeReceipt({...x,currency:'TON'}));});
