import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateDistribution} from './distribution-guard.mjs';
const close={complete:true,approved:true,unresolvedCount:0,mismatchCount:0,afterTaxProfitCents:10000n};
test('approved reconciled close uses 49/51 policy',()=>assert.deepEqual(calculateDistribution(close),{status:'calculated',allocation:{owner:4900n,development:5100n}}));
test('incomplete or discrepant close blocks distribution',()=>{
 for(const c of [null,{}, {...close,complete:false},{...close,approved:false},{...close,mismatchCount:1},{...close,unresolvedCount:1},{...close,mismatchCount:undefined},{...close,afterTaxProfitCents:10000}])
 assert.deepEqual(calculateDistribution(c),{status:'blocked',allocation:null});
});
test('approved loss produces zero allocation',()=>assert.deepEqual(calculateDistribution({...close,afterTaxProfitCents:-1n}),{status:'calculated',allocation:{owner:0n,development:0n}}));
