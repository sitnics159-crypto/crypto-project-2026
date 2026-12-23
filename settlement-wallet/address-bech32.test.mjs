import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePublicRecipient} from './address-candidates.mjs';
const normalize=a=>normalizePublicRecipient('BTC','bitcoin-mainnet',a);
test('native SegWit v0 checksum and network',()=>{
 const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
 assert.deepEqual(normalize(address),{address,identity:'segwit-v0:751e76e8199196d454941c45d1b3a323f1433bd6'});
 for(const bad of [address.slice(0,-1)+'5',address.toUpperCase(),'tb'+address.slice(2),address.slice(0,-1)])assert.equal(normalize(bad),null);
 assert.ok(normalize('1BoatSLRHtKNngkdXEeobR76b53LETtpyT'));
});
