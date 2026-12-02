import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEntitlementCheck} from './server-entitlements.mjs';
const record={userId:'alice',catalogVersion:'launch-v1',status:'active',plan:'business',startsAtMs:0,endsAtMs:Number.MAX_SAFE_INTEGER};
test('trusted identity determines lookup, not request claims',async()=>{
 const allows=createEntitlementCheck({authenticate:async()=>({userId:'alice'}),loadSubscription:async id=>{assert.equal(id,'alice');return record;}});
 assert.equal(await allows({userId:'bob',plan:'enterprise'},'corporateReports'),true);
});
test('deny missing identity, cross-account records, expired subscriptions and adapter errors',async()=>{
 for(const [authenticate,loadSubscription] of [
 [async()=>null,async()=>record],
 [async()=>({userId:'bob'}),async()=>record],
 [async()=>({userId:'alice'}),async()=>({...record,endsAtMs:1})],
 [async()=>({userId:'alice'}),async()=>{throw Error('offline')}],
 [async()=>{throw Error('invalid session')},async()=>record]
 ]) assert.equal(await createEntitlementCheck({authenticate,loadSubscription})({},'corporateReports'),false);
 assert.equal(await createEntitlementCheck()({},'corporateReports'),false);
});
