import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdWalletReader } from './usd-wallet-reader.mjs';
const owner = '12345678-1234-1234-1234-123456789abc';
test('disabled live evidence never queries database', async () => {
 const read = createUsdWalletReader({query(){throw Error('unexpected query')}});
 assert.deepEqual(await read(owner), {currency:'USD',status:'unverified',balances:[],transactions:[]});
});
test('invalid identity fails before querying', async () => {
 const read = createUsdWalletReader({query(){throw Error('unexpected query')}}, {liveEvidence:true});
 await assert.rejects(read('invalid'), /Authenticated owner required/);
});
test('both queries are scoped to authenticated owner', async () => {
 const calls=[];
 const read=createUsdWalletReader({async query(sql,args){calls.push({sql,args});return {rows:[]}}}, {liveEvidence:true});
 assert.equal((await read(owner)).status,'unverified');
 assert.equal(calls.length,2);
 for(const call of calls){assert.deepEqual(call.args,[owner]);assert.match(call.sql,/a\.user_id = \$1/);}
});
test('database errors do not become zero balances', async () => {
 const read=createUsdWalletReader({async query(){throw Error('offline')}}, {liveEvidence:true});
 await assert.rejects(read(owner),/offline/);
});
test('observations preserve integer cents as text', async () => {
 const balance={provider_key:'example',available_cents:'9007199254740993'};
 let count=0;
 const read=createUsdWalletReader({async query(){return {rows:count++===0?[balance]:[]}}}, {liveEvidence:true});
 const result=await read(owner);
 assert.equal(result.status,'observed');
 assert.deepEqual(result.balances,[balance]);
});
