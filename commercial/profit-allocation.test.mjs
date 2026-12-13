import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allocateProfit} from './profit-allocation.mjs';
test('approved 49/51 split',()=>assert.deepEqual(allocateProfit(100000n),{owner:49000n,development:51000n}));
test('no distribution on loss or zero',()=>{for(const n of [-100n,0n])assert.deepEqual(allocateProfit(n),{owner:0n,development:0n});});
test('cent conservation and project remainder',()=>{
 for(let n=0n;n<10000n;n++){
 const a=allocateProfit(n);
 assert.equal(a.owner+a.development,n);
 assert.equal(a.owner,n*49n/100n);
 assert.ok(a.development*100n>=n*51n);
 }
});
test('large integer amounts',()=>{const n=900719925474099300n;assert.deepEqual(allocateProfit(n),{owner:n*49n/100n,development:n*51n/100n});});
test('reject non-bigint inputs',()=>{for(const n of [1.5,100,'100',null])assert.throws(()=>allocateProfit(n),TypeError);});
