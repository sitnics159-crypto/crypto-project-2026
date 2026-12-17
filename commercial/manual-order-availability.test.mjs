import { test } from 'node:test';
import assert from 'node:assert/strict';
import { manualOrderAvailability } from '../account/manual-order-availability.mjs';

const verified = { enabled:true, identityOnly:false, profileVisible:true };
test('only a verified Free customer sees purchase controls', () => {
  assert.equal(manualOrderAvailability({...verified,plan:'free'}),'available');
  for (const plan of ['basic','pro','business','enterprise']) {
    assert.equal(manualOrderAvailability({...verified,plan}),'active');
  }
});
test('unknown or unavailable subscription fails closed', () => {
  for (const plan of [undefined,null,'','unknown','Free']) {
    assert.equal(manualOrderAvailability({...verified,plan}),'unavailable');
  }
  for (const override of [{enabled:false},{identityOnly:true},{profileVisible:false},{enabled:undefined}]) {
    assert.equal(manualOrderAvailability({...verified,plan:'free',...override}),'unavailable');
  }
});
test('refresh reflects transition from Free to paid and back to Free', () => {
  for (const [plan,expected] of [['free','available'],['pro','active'],[undefined,'unavailable'],['free','available']]) {
    assert.equal(manualOrderAvailability({...verified,plan}),expected);
  }
});
