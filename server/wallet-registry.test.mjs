import test from 'node:test';
import assert from 'node:assert/strict';
import {createWalletRegistry} from './wallet-registry.mjs';
test('registry rejects unknown wallets and scopes reads by subject',async()=>{
 const calls=[];const db={query:async(...args)=>{calls.push(args);return {rowCount:1,rows:[]};}};
 const r=createWalletRegistry(db);
 await assert.rejects(r.record('owner','ethereum','0x0000000000000000000000000000000000000000'));
 assert.equal(calls.length,0);
 await r.record('owner','ethereum','0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59');
 await r.read('owner');
 assert.deepEqual(calls[0][1],['owner','ethereum','0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59']);
 assert.deepEqual(calls[1][1],['owner']);
});

import {TRON_OWNER} from '../wallet/tron-signing.mjs';
import {OWNER as READ_ONLY_OWNER} from '../wallet/tron-preview.mjs';
test('TRON registry accepts only the signing address, not the read-only address',async()=>{
 const calls=[];const registry=createWalletRegistry({query:async(...args)=>{calls.push(args);return {rowCount:1};}});
 await assert.rejects(registry.record('owner','tron',READ_ONLY_OWNER));
 assert.equal(calls.length,0);
 await registry.record('owner','tron',TRON_OWNER);
 assert.deepEqual(calls[0][1],['owner','tron',TRON_OWNER]);
});
