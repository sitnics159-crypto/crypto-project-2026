import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyProfit} from './profit-verification.mjs';
test('profit verification requires independent matching approval',()=>{
 const s={periodId:'2026-11',revenueCents:10000n,expenseCents:2000n,taxCents:1000n,preparedBy:'accountant',reconciled:true};
 const a={...s,approved:true,approvedBy:'reviewer',netCents:7000n};
 assert.equal(verifyProfit(s,a),7000n);
 for(const patch of [{approvedBy:'accountant'},{netCents:7001n},{taxCents:0n},{periodId:'other'},{approved:false}])assert.equal(verifyProfit(s,{...a,...patch}),null);
 assert.equal(verifyProfit({...s,reconciled:false},a),null);
 assert.equal(verifyProfit({...s,taxCents:-1n},{...a,taxCents:-1n}),null);
});
