import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approvalDigest} from './approval-digest.mjs';
test('digest binds every approval field',()=>{
 const p={periodId:'2026-11',preparedBy:'a',reviewerId:'b',sessionId:'s',challengeId:'c',revenueCents:1000n,expenseCents:200n,taxCents:100n};
 const d=approvalDigest(p);
 assert.match(d,/^[a-f0-9]{64}$/);
 assert.equal(approvalDigest(Object.fromEntries(Object.entries(p).reverse())),d);
 for(const k of Object.keys(p))assert.notEqual(approvalDigest({...p,[k]:typeof p[k]==='bigint'?p[k]+1n:p[k]+'x'}),d);
 assert.throws(()=>approvalDigest({...p,taxCents:-1n}));
 assert.throws(()=>approvalDigest({...p,revenueCents:1000}));
});
