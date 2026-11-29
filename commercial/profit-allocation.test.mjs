import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allocateProfit} from './profit-allocation.mjs';
test('approved split: zero to owner, 25% developer, 75% project',()=>assert.deepEqual(allocateProfit(100000n),{owner:0n,developer:25000n,development:75000n}));
test('no distribution on loss',()=>assert.deepEqual(allocateProfit(-100n),{owner:0n,developer:0n,development:0n}));
test('exact cent conservation and approved split',()=>{
 for(let n=0n;n<1000n;n++){
 const a=allocateProfit(n);
 assert.equal(a.owner+a.developer+a.development,n);
 assert.equal(a.owner,0n);
 assert.equal(a.developer,n/4n);
 assert.equal(a.development,n-a.developer);
 }
});
test('reject floating point inputs',()=>assert.throws(()=>allocateProfit(1.5),TypeError));
