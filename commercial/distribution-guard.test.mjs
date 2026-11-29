import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateDistribution} from './distribution-guard.mjs';
const close={complete:true,approved:true,unresolvedCount:0,mismatchCount:0,afterTaxProfitCents:10000n};
test('approved reconciled close uses 25/25/50 policy',()=>assert.deepEqual(calculateDistribution(close),{status:'calculated',allocation:{owner:2500n,developer:2500n,development:5000n}}));
test('incomplete or discrepant close blocks distribution',()=>{
 for(const c of [null,{}, {...close,complete:false},{...close,approved:false},{...close,mismatchCount:1},{...close,unresolvedCount:1},{...close,mismatchCount:undefined},{...close,afterTaxProfitCents:10000}])
 assert.deepEqual(calculateDistribution(c),{status:'blocked',allocation:null});
});
