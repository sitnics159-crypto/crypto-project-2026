import {test} from 'node:test';
import assert from 'node:assert/strict';
import {effectiveLaunchPlan,effectivePlan,subscriptionAllows} from './subscriptions.mjs';
const record={plan:'pro',status:'active',startsAtMs:1000,endsAtMs:2000};
test('subscription start and expiry boundaries',()=>{
 for(const [now,plan] of [[999,'free'],[1000,'pro'],[1999,'pro'],[2000,'free']])
  assert.equal(effectivePlan(record,now),plan);
});
test('invalid and inactive records deny paid access',()=>{
 for(const r of [null,{}, {...record,status:'pending'}, {...record,status:'cancelled'}, {...record,plan:'constructor'}, {...record,endsAtMs:Infinity}, {...record,startsAtMs:'1000'}, {...record,endsAtMs:1000}])
  assert.equal(subscriptionAllows(r,'professionalPdf',1500),false);
});
test('active plan controls features',()=>{
 assert.equal(subscriptionAllows(record,'professionalPdf',1500),true);
 assert.equal(subscriptionAllows(record,'corporateReports',1500),false);
 assert.equal(subscriptionAllows({...record,plan:'business'},'corporateReports',1500),true);
});

test('account accepts the launch catalog without granting new legacy entitlements',()=>{
 for(const plan of ['free','basic','pro','business','enterprise']){
  const candidate={...record,plan};
  assert.equal(effectiveLaunchPlan(candidate,1500),plan);
  assert.equal(effectiveLaunchPlan(candidate,2000),'free');
 }
 for(const plan of ['basic','enterprise']){
  assert.equal(effectivePlan({...record,plan},1500),'free');
  assert.equal(subscriptionAllows({...record,plan},'advancedAnalytics',1500),false);
 }
 assert.equal(effectiveLaunchPlan({...record,plan:'unknown'},1500),'free');
 assert.equal(effectiveLaunchPlan({...record,status:'cancelled'},1500),'free');
});
