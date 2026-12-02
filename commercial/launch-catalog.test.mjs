import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LAUNCH_CATALOG,LAUNCH_PAYMENTS_ENABLED} from './launch-catalog.mjs';
test('approved launch prices and quote-only enterprise',()=>{
 assert.deepEqual(Object.keys(LAUNCH_CATALOG),['free','basic','pro','business','enterprise']);
 assert.deepEqual(Object.values(LAUNCH_CATALOG).map(p=>p.priceCents),[0,900,2900,9900,null]);
 assert.equal(LAUNCH_CATALOG.enterprise.minimumCents,29900);
 assert.equal(LAUNCH_PAYMENTS_ENABLED,false);
 for(const p of Object.values(LAUNCH_CATALOG)) {assert.equal(p.checkout,false);assert.ok(Object.isFrozen(p));}
});
