import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createTestSessionCheck} from './test-session-postgres.mjs';
const token='ab'.repeat(32);
const row={userId:'fixture',plan:'basic',status:'active',catalogVersion:'launch-v1',startsAtMs:'0',endsAtMs:String(Number.MAX_SAFE_INTEGER)};
test('hashed token is bound separately from SQL',async()=>{
 const check=createTestSessionCheck({query:async(sql,params)=>{
 assert.ok(sql.includes('$1'));
 assert.ok(sql.includes('s.revoked_at IS NULL'));
 assert.ok(sql.includes('s.expires_at>now()'));
 assert.deepEqual(params,[createHash('sha256').update(token).digest()]);
 return {rows:[row]};
 }});
 assert.equal(await check(token,'advancedAnalytics'),true);
 assert.equal(await check(token,'corporateReports'),false);
});
test('invalid token never queries database',async()=>{
 let calls=0;
 const check=createTestSessionCheck({query:async()=>{calls++;return {rows:[row]}}});
 assert.equal(await check("' OR true --",'advancedAnalytics'),false);
 assert.equal(calls,0);
});
test('missing, ambiguous, expired and failed lookups deny access',async()=>{
 for(const rows of [[],[row,row],[{...row,endsAtMs:'1'}],[{...row,status:'cancelled'}]])
 assert.equal(await createTestSessionCheck({query:async()=>({rows})})(token,'advancedAnalytics'),false);
 assert.equal(await createTestSessionCheck({query:async()=>{throw Error('offline')}})(token,'advancedAnalytics'),false);
});
