import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPaynetFixtureReport} from './paynet-fixture-reconciliation.mjs';
const fixture={total_orders:'3',matched_orders:'1',pending_orders:'1',expired_orders:'1',invalid_orders:'0',matched_cents:'2900'};
const db=row=>({query:async(sql)=>{assert.equal(sql,'SELECT * FROM commercial.reconcile_paynet_fixtures()');return {rows:[row]};}});
test('fixture report distinguishes matched pending and expired orders',async()=>{
 assert.deepEqual(await readPaynetFixtureReport(db(fixture)),{action:'reported',currency:'EUR',mode:'offline_fixture',...fixture});
});
test('invalid evidence and inconsistent totals require review',async()=>{
 assert.equal((await readPaynetFixtureReport(db({...fixture,invalid_orders:'1',pending_orders:'0'}))).action,'reconcile');
 assert.equal((await readPaynetFixtureReport(db({...fixture,total_orders:'4'}))).action,'reconcile');
 assert.equal((await readPaynetFixtureReport(db({...fixture,matched_cents:'0'}))).action,'reconcile');
 assert.equal((await readPaynetFixtureReport(db({...fixture,matched_cents:'-1'}))).action,'unavailable');
});
test('report recovers from database outage without inventing totals',async()=>{
 let calls=0;const connection={query:async()=>{if(++calls===1)throw Error('offline');return {rows:[fixture]};}};
 assert.deepEqual(await readPaynetFixtureReport(connection),{action:'unavailable'});
 assert.equal((await readPaynetFixtureReport(connection)).action,'reported');
});
