import test from 'node:test';
import assert from 'node:assert/strict';
import {createWalletRegistry} from './wallet-registry.mjs';
test('registry rejects unknown wallets and scopes reads by subject',async()=>{
 const calls=[];const db={query:async(...args)=>{calls.push(args);return {rowCount:1,rows:[]};}};
 const r=createWalletRegistry(db);
 await assert.rejects(r.record('owner','ethereum','0x0000000000000000000000000000000000000000'));
 assert.equal(calls.length,0);
 await r.record('owner','ethereum','0x1ce523917948e0e617da385d3c3ba9dd21ceb350');
 await r.read('owner');
 assert.deepEqual(calls[0][1],['owner','ethereum','0x1ce523917948e0e617da385d3c3ba9dd21ceb350']);
 assert.deepEqual(calls[1][1],['owner']);
});
